/**
 * Brand, navigation and business details.
 *
 * Business facts are NOT invented: every unknown value is a `TODO-VERIFY:`
 * placeholder (listed in CONTENT_TODO.md). UI components call `isTodo()` and
 * hide placeholders in production; in development they render a visible
 * "TODO-VERIFY" chip so nothing slips through unnoticed.
 */
import { andamanPlace, routes } from "./routes";

export const site = {
  name: "Andaman Chalo",
  tagline: "Plan smarter trips, trusted by real travellers",
  description:
    "Plan your Andaman Islands trip with day-by-day itineraries, practical guides and reviews from real travellers.",
  locale: "en-IN",
  themeColor: "#0E7C86",
} as const;

export const TODO = "TODO-VERIFY:" as const;
export const isTodo = (value: string | null | undefined): boolean =>
  !value || value.trim().startsWith(TODO);

export const business = {
  legalName: "Andaman Chalo",
  address: `${TODO} registered office address`,
  phone: `${TODO} customer support phone number`,
  email: `${TODO} customer support email`,
  supportHours: `${TODO} support hours (IST)`,
  /** null: not registered for GST (confirmed by the owner, 2026-12-12). Put the GSTIN here once registered. */
  gstin: null as string | null,
  /** Set to null if no A&N tourism registration applies to the business. */
  tourismRegistration: `${TODO} A&N tourism department registration number` as string | null,
  /** Office location for the contact page map; null until confirmed. */
  officeCoordinates: null as { lat: number; lng: number } | null,
  /** Data protection contact (DPDP Act grievance officer): name and email. */
  grievanceOfficer: `${TODO} grievance officer name`,
  grievanceEmail: `${TODO} grievance officer email`,
} as const;

/**
 * The About page story. `story` describes what Andaman Chalo does, drafted at
 * the owner's request (2026-12-12) from what the site really offers; paragraphs
 * are separated by a blank line. The rest are facts about real people and the
 * business, so they are never drafted: null hides them until the founders add
 * them (a founding story, the year, experience and base build trust).
 */
export const aboutUs = {
  founded: null as string | null,
  story:
    "Andaman Chalo is an online guide and trip planner for the Andaman Islands. A trip here needs more planning than most: you travel between islands by ferry, some places have their own entry rules, and the season changes what you can do.\n\n" +
    "We bring the practical information together in one place, show when each fact was last checked, and let you build a day-by-day plan that you can change. When you are ready to travel, our team can turn your plan into a quote and help you book it.",
  experience: null as string | null,
  base: null as string | null,
  teamPhoto: `${TODO} a real team photo (upload it in Admin, then link it here)`,
} as const;

export interface NavLink {
  label: string;
  href: string;
  description?: string;
}

export interface NavSection {
  title: string;
  links: NavLink[];
}

export type NavItem =
  | { label: string; href: string }
  | { label: string; sections: NavSection[]; footer?: NavLink };

/** Andaman places in menu order (slugs match content/seed/andaman). */
export const andamanPlaces: NavLink[] = [
  { label: "Port Blair (Sri Vijaya Puram)", href: andamanPlace("port-blair") },
  { label: "Havelock Island (Swaraj Dweep)", href: andamanPlace("havelock-island") },
  { label: "Neil Island (Shaheed Dweep)", href: andamanPlace("neil-island") },
  { label: "Baratang Island", href: andamanPlace("baratang-island") },
  { label: "Ross Island (Netaji Subhas Chandra Bose Dweep)", href: andamanPlace("ross-island") },
];

const shortName = (label: string) => label.replace(/\s*\(.*\)$/, "");

export const mainNav: NavItem[] = [
  {
    label: "Destinations",
    sections: [
      { title: "Andaman Islands", links: andamanPlaces },
      {
        title: "Plan your visit",
        links: [
          { label: "Best time to visit", href: routes.guide("best-time-to-visit-andaman") },
          { label: "How to reach", href: routes.guide("how-to-reach-andaman") },
          { label: "Permits and entry rules", href: routes.guide("andaman-permits") },
          { label: "Trip budget", href: routes.guide("andaman-trip-budget") },
        ],
      },
    ],
    footer: { label: "All destinations", href: routes.destinations },
  },
  {
    label: "Things to do",
    sections: [
      {
        title: "By island",
        links: andamanPlaces.map((p) => ({
          label: `In ${shortName(p.label)}`,
          href: routes.thingsToDo(p.href.split("/").pop()!),
        })),
      },
    ],
  },
  { label: "Itineraries", href: routes.itineraries },
  { label: "Guides", href: routes.guides },
  { label: "Stories", href: routes.stories },
];

export const footerNav: NavSection[] = [
  {
    title: "Explore",
    links: [
      { label: "Destinations", href: routes.destinations },
      { label: "Itineraries", href: routes.itineraries },
      { label: "Guides", href: routes.guides },
      { label: "Traveller stories", href: routes.stories },
      { label: "Reviews", href: routes.reviews },
    ],
  },
  {
    title: "Plan",
    links: [
      { label: "Itinerary builder", href: routes.itineraryBuilder },
      { label: "Search", href: routes.search },
      { label: "Contact us", href: routes.contact },
    ],
  },
  {
    title: "Trust",
    links: [
      { label: "About us", href: routes.about },
      { label: "How we review", href: routes.howWeReview },
      { label: "Editorial policy", href: routes.editorialPolicy },
    ],
  },
  {
    title: "Legal",
    links: [
      { label: "Privacy policy", href: routes.privacy },
      { label: "Terms of use", href: routes.terms },
      { label: "Cancellation & refunds", href: routes.cancellation },
      { label: "Cookie policy", href: routes.cookies },
    ],
  },
];

/** wa.me link for the configured WhatsApp number, or null when not set. */
export function whatsappLink(number: string | undefined, text?: string): string | null {
  if (!number) return null;
  const digits = number.replace(/\D/g, "");
  if (digits.length < 8) return null;
  return `https://wa.me/${digits}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
}
