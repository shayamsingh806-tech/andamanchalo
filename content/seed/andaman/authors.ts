import { rt } from "@/lib/content/rich-text";
import { todo } from "@/lib/content/todo";
import type { AuthorSeed } from "../types";

/**
 * Byline for seeded content. It is the team, not an invented person: real
 * editors (name, photo, credentials) must be added before launch (E-E-A-T,
 * spec §6), which is why credentials are a TODO-VERIFY placeholder.
 */
export const editorialTeam: AuthorSeed = {
  slug: "andaman-chalo-editorial-team",
  name: "Andaman Chalo Editorial Team",
  isTeam: true,
  jobTitle: "Editorial team",
  credentials: [todo("real editors' names, photos and credentials (e.g. local experience, dive certifications)")],
  location: todo("where the editorial team is based"),
  bio: rt.doc(
    rt.p(
      "The Andaman Chalo editorial team researches and writes our destination guides, itineraries and travel tips. Facts that change, such as ferry times, entry fees and permit rules, are checked against official sources and dated on each page.",
    ),
    rt.p(
      "Read how we work in our ",
      rt.link("editorial policy", "/editorial-policy"),
      " and how reviews are handled in ",
      rt.link("how we review", "/how-we-review"),
      ".",
    ),
  ),
};
