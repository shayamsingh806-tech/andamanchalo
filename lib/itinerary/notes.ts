/**
 * Guards on free text written by the AI (day notes, overview, title).
 *
 * The prompt forbids prices, times, distances and phone numbers, but a
 * prompt is not a guarantee. Any sentence that looks like one of those facts
 * is dropped before a traveller sees it: wrong travel facts destroy trust.
 */

const RISKY: RegExp[] = [
  /[₹$€£]/, // currency symbols
  /\b(?:rs\.?|inr|rupees?)\s*\d|\d\s*(?:rs\.?|inr|rupees?)\b/i, // "Rs 500", "500 rupees"
  /\b\d+(?:[.,]\d+)?\s*(?:km|kms|kilomet(?:re|er)s?|miles?|metres?|meters?)\b/i, // distances
  /\b\d+(?:[.,]\d+)?\s*(?:mins?|minutes?|hrs?|hours?)\b/i, // durations
  /\b\d{1,2}(?::\d{2})?\s*(?:am|pm|a\.m\.|p\.m\.)/i, // clock times
  /\b\d{1,2}[:.]\d{2}\b/, // 14:30, 9.30
  /\+?\d[\d\s().-]{7,}\d/, // phone numbers
  /\b(?:open|opens|closes|closed)\b[^.]*\d/i, // "opens at 9", "closed on 2nd"
  /TODO-VERIFY/i,
  /https?:\/\/|www\./i, // links
];

export const isRiskyText = (text: string) => RISKY.some((re) => re.test(text));

/** Sentences of `text` without risky ones, trimmed to `max` characters (or null). */
export function safeText(text: string | null | undefined, max: number): string | null {
  if (!text) return null;
  const sentences = text
    .replace(/\s+/g, " ")
    .trim()
    .split(/(?<=[.!?])\s+/)
    .filter((s) => s && !isRiskyText(s));
  let out = "";
  for (const s of sentences) {
    const next = out ? `${out} ${s}` : s;
    if (next.length > max) break;
    out = next;
  }
  return out || null;
}
