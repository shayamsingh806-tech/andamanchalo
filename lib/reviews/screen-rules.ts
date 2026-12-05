import { z } from "zod";

/*
 * Pre-screen for reviews and stories: cheap deterministic checks plus the
 * shape of the AI's verdict. Pure functions, so they are unit-tested and the
 * mock AI provider can reuse them. The pre-screen never publishes or rejects
 * anything by itself: it gives moderators flags and a risk score, and (only
 * when an admin switches auto-approval on) lets clean content from trusted
 * contributors skip the queue.
 */

export const SCREEN_FLAGS = [
  // deterministic
  "link",
  "email",
  "phone",
  "profanity",
  "shouting",
  "duplicate",
  // AI
  "spam",
  "personal_data",
  "off_topic",
  "promotional",
  "abusive",
] as const;
export type ScreenFlag = (typeof SCREEN_FLAGS)[number];

export const SCREEN_FLAG_LABELS: Record<ScreenFlag, string> = {
  link: "Contains a link",
  email: "Contains an email address",
  phone: "Contains a phone number",
  profanity: "Profanity",
  shouting: "Mostly capital letters",
  duplicate: "Very similar to another post",
  spam: "Looks like spam",
  personal_data: "Personal data about someone",
  off_topic: "Off topic",
  promotional: "Promotional",
  abusive: "Abusive or hateful",
};

// URLs and bare domains ("visit cheapferries.in"). Our own internal links are fine.
const LINK = /\b(?:https?:\/\/|www\.)\S+|\b[a-z0-9-]{2,}\.(?:com|in|net|org|co|io|info|biz|xyz|me|app|site|online|shop|travel)(?:\/\S*)?\b/i;
const EMAIL = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i;
// 10+ digits, allowing spaces, dashes, dots and a leading +, e.g. "+91 98765 43210".
const PHONE = /(?:\+?\d[\s.-]?){10,}/;
// A short list of unambiguous English and Hindi/Hinglish profanity. The AI
// check catches the rest; this only makes sure the obvious cases are flagged
// even when AI is off. Matched as whole words.
const PROFANITY = [
  "fuck", "fucking", "fucked", "shit", "bullshit", "bastard", "bitch", "asshole", "dickhead", "motherfucker",
  "chutiya", "chutiye", "madarchod", "behenchod", "bhenchod", "bhosdike", "gandu", "harami", "randi",
];
const PROFANITY_RE = new RegExp(`\\b(?:${PROFANITY.join("|")})\\b`, "i");

export interface TextScreen {
  flags: ScreenFlag[];
  /** What matched, for the moderator (never shown publicly). */
  matches: string[];
}

/** Deterministic checks on the text a visitor wrote. */
export function screenText(text: string, siteHost?: string): TextScreen {
  const flags = new Set<ScreenFlag>();
  const matches: string[] = [];

  const links = [...text.matchAll(new RegExp(LINK, "gi"))].map((m) => m[0]);
  const external = links.filter((l) => !siteHost || !l.toLowerCase().includes(siteHost.toLowerCase()));
  // "e.g." or a domain-shaped place name can trip the bare-domain rule; an
  // email address is reported as an email, not a link.
  const emails = [...text.matchAll(new RegExp(EMAIL, "gi"))].map((m) => m[0]);
  const realLinks = external.filter((l) => !emails.some((e) => e.toLowerCase().includes(l.toLowerCase())));
  if (realLinks.length) {
    flags.add("link");
    matches.push(...realLinks.slice(0, 3));
  }
  if (emails.length) {
    flags.add("email");
    matches.push(...emails.slice(0, 2));
  }
  const phone = PHONE.exec(text);
  if (phone && phone[0].replace(/\D/g, "").length <= 15) {
    flags.add("phone");
    matches.push(phone[0].trim());
  }
  const swear = PROFANITY_RE.exec(text);
  if (swear) {
    flags.add("profanity");
    matches.push(swear[0]);
  }
  const letters = text.replace(/[^A-Za-z]/g, "");
  if (letters.length >= 40 && letters.replace(/[^A-Z]/g, "").length / letters.length > 0.7) flags.add("shouting");

  return { flags: [...flags], matches };
}

/** What the AI is asked to return. Each field is a yes/no plus an overall risk. */
export const aiVerdictSchema = z.object({
  spam: z.boolean().describe("Advertising, SEO spam, gibberish, or content not written by a real visitor."),
  profanity: z.boolean().describe("Swearing or vulgar language."),
  abusive: z.boolean().describe("Hate, harassment, threats or slurs against a person or group."),
  personal_data: z
    .boolean()
    .describe("Names with contact details, phone numbers, addresses, or other details that identify a private person."),
  off_topic: z.boolean().describe("Not about the place or experience being reviewed."),
  promotional: z.boolean().describe("Promotes a business, agent, website, social account or deal, or asks readers to contact someone."),
  risk: z.number().min(0).max(1).describe("0 = clearly fine to publish, 1 = clearly must not be published."),
  reasons: z.array(z.string().max(200)).max(3).describe("Short notes for the moderator. Empty when nothing is wrong."),
});
export type AiVerdict = z.infer<typeof aiVerdictSchema>;

/** The stored result (reviews.ai_screen / stories.ai_screen). */
export interface StoredScreen {
  v: 1;
  screenedAt: string;
  rules: TextScreen;
  ai: { status: "ok"; model: string; verdict: AiVerdict } | { status: "skipped" | "timeout" | "refused" | "error" };
  duplicates: { id: string; similarity: number; sameAuthor: boolean }[];
}

/** A near-copy of another post counts as a duplicate. */
export const DUPLICATE_SIMILARITY = 0.8;

/** Fold the checks into flags and one risk score (0..1). */
export function combineScreen(screen: Omit<StoredScreen, "v" | "screenedAt">): { flags: ScreenFlag[]; risk: number } {
  const flags = new Set<ScreenFlag>(screen.rules.flags);
  let risk = 0;
  const bump = (r: number) => (risk = Math.max(risk, r));

  if (flags.has("link")) bump(0.5);
  if (flags.has("email") || flags.has("phone")) bump(0.6);
  if (flags.has("profanity")) bump(0.5);
  if (flags.has("shouting")) bump(0.3);

  if (screen.duplicates.some((d) => d.similarity >= DUPLICATE_SIMILARITY)) {
    flags.add("duplicate");
    bump(0.7);
  }

  if (screen.ai.status === "ok") {
    const v = screen.ai.verdict;
    for (const key of ["spam", "profanity", "abusive", "personal_data", "off_topic", "promotional"] as const) {
      if (v[key]) flags.add(key);
    }
    bump(v.risk);
  }
  return { flags: [...flags], risk: Math.round(risk * 1000) / 1000 };
}

/** Auto-approval (when enabled) needs a clean screen: no flags, low risk, and a real AI verdict. */
export const AUTO_APPROVE_MAX_RISK = 0.2;

export function eligibleForAutoApprove(
  screen: Pick<StoredScreen, "ai">,
  combined: { flags: ScreenFlag[]; risk: number },
): boolean {
  return screen.ai.status === "ok" && combined.flags.length === 0 && combined.risk <= AUTO_APPROVE_MAX_RISK;
}

/** Settings row `auto_approve`: {"enabled": false, "min_trust_level": 3}. */
export const autoApproveSettingSchema = z
  .object({ enabled: z.boolean().default(false), min_trust_level: z.number().int().min(0).max(10).default(3) })
  .catch({ enabled: false, min_trust_level: 3 });

/** Deterministic AI stand-in for AI_PROVIDER=mock: flags follow the rules. */
export function mockVerdict(text: string): AiVerdict {
  const rules = screenText(text);
  const has = (f: ScreenFlag) => rules.flags.includes(f);
  return {
    spam: /\b(buy now|click here|best price|cheap deals?)\b/i.test(text),
    profanity: has("profanity"),
    abusive: false,
    personal_data: has("phone") || has("email"),
    off_topic: false,
    promotional: has("link"),
    risk: rules.flags.length ? 0.6 : 0.05,
    reasons: rules.flags.length ? ["Mock screen: the deterministic rules matched."] : [],
  };
}
