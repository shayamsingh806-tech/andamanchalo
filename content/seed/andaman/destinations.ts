import type { DestinationSeed } from "../types";

/**
 * India -> Andaman and Nicobar Islands -> places.
 * Names follow Phase 0 decision #11: the familiar name first (it is what
 * travellers search for), the official name in brackets and in altNames.
 * Coordinates are intentionally absent (TODO-VERIFY in CONTENT_TODO.md).
 */
export const andamanTree: DestinationSeed = {
  kind: "country",
  slug: "india",
  name: "India",
  isoCode: "IN",
  children: [
    {
      kind: "region",
      slug: "andaman-and-nicobar-islands",
      name: "Andaman and Nicobar Islands",
      altNames: ["Andaman Islands", "Andamans"],
      isoCode: "IN-AN",
      children: [
        {
          kind: "place",
          slug: "port-blair",
          name: "Port Blair",
          displayName: "Port Blair (Sri Vijaya Puram)",
          altNames: ["Sri Vijaya Puram"],
          sortOrder: 1,
        },
        {
          kind: "place",
          slug: "havelock-island",
          name: "Havelock Island",
          displayName: "Havelock Island (Swaraj Dweep)",
          altNames: ["Swaraj Dweep", "Havelock"],
          sortOrder: 2,
        },
        {
          kind: "place",
          slug: "neil-island",
          name: "Neil Island",
          displayName: "Neil Island (Shaheed Dweep)",
          altNames: ["Shaheed Dweep", "Neil"],
          sortOrder: 3,
        },
        {
          kind: "place",
          slug: "baratang-island",
          name: "Baratang Island",
          altNames: ["Baratang"],
          sortOrder: 4,
        },
        {
          kind: "place",
          slug: "ross-island",
          name: "Ross Island",
          displayName: "Ross Island (Netaji Subhas Chandra Bose Dweep)",
          altNames: ["Netaji Subhas Chandra Bose Dweep"],
          sortOrder: 5,
        },
      ],
    },
  ],
};
