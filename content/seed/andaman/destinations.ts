import { todo } from "@/lib/content/todo";
import type { BlockSeed, DestinationSeed, FaqSeed } from "../types";

/**
 * India -> Andaman and Nicobar Islands -> places.
 * Names follow Phase 0 decision #11: the familiar name first (it is what
 * travellers search for), the official name in brackets and in altNames.
 * Coordinates are intentionally absent (TODO-VERIFY in CONTENT_TODO.md).
 *
 * Text is a cautious first draft for an editor: no numbers, prices, timings
 * or schedules; every such fact is a TODO-VERIFY placeholder.
 */

const AIRPORT = "Veer Savarkar International Airport, Port Blair (Sri Vijaya Puram)";

/** The key-facts table every place page shows (spec §4, block 3). */
function placeKeyFacts(overrides: {
  nearest: string;
  reach: string;
  permits?: string;
}): BlockSeed {
  return {
    type: "key_facts",
    heading: "Key facts at a glance",
    data: {
      rows: [
        { label: "Best time to visit", value: todo("best months, monsoon and cyclone season") },
        { label: "Ideal duration", value: todo("recommended number of days") },
        { label: "Nearest airport / port", value: overrides.nearest },
        { label: "How to reach", value: overrides.reach },
        { label: "Budget per day", value: todo("typical daily budget range in INR, with source and date") },
        { label: "Language", value: todo("languages commonly spoken; whether English and Hindi are understood") },
        { label: "Network & ATMs", value: todo("mobile networks with coverage, internet and ATM availability") },
        { label: "Permits", value: overrides.permits ?? todo("permit rules for Indian and foreign nationals") },
      ],
    },
  };
}

const bestTime = (place: string): BlockSeed => ({
  type: "best_time",
  heading: `When is the best time to visit ${place}?`,
  data: {
    months: [],
    todo: todo(`month-by-month weather, crowd levels and sea conditions for ${place}`),
  },
});

const whereToStay = (place: string): BlockSeed => ({
  type: "where_to_stay",
  heading: `Where should I stay in ${place}?`,
  data: {
    tiers: [
      { level: "budget", areas: todo("areas with budget stays"), text: todo("what budget stays are like and typical price range") },
      { level: "mid", areas: todo("areas with mid-range stays"), text: todo("what mid-range stays offer and typical price range") },
      { level: "luxury", areas: todo("areas with luxury resorts"), text: todo("what luxury stays offer and typical price range") },
    ],
  },
});

const faq = (question: string, answer: string): FaqSeed => ({ question, answer });

const commonFaqs = (place: string): FaqSeed[] => [
  faq(
    `What is the best time to visit ${place}?`,
    `${todo(`best months to visit ${place}, monsoon and cyclone season`)} Sea conditions decide whether boats and water activities run, so check the forecast before you book.`,
  ),
  faq(
    `Do I need a permit to visit ${place}?`,
    `${todo(`current permit rules for ${place} for Indian and foreign nationals`)} Rules differ for restricted areas and tribal reserves, so check the latest official guidance before you travel.`,
  ),
  faq(
    `Is there mobile network and an ATM in ${place}?`,
    `${todo(`mobile networks, internet quality and ATM availability in ${place}`)} Carry some cash in case card machines or ATMs are not working.`,
  ),
];

const portBlair: DestinationSeed = {
  kind: "place",
  slug: "port-blair",
  name: "Port Blair",
  displayName: "Port Blair (Sri Vijaya Puram)",
  altNames: ["Sri Vijaya Puram"],
  sortOrder: 1,
  tags: ["history", "beaches"],
  summary:
    "The capital of the Andaman and Nicobar Islands and the main arrival point by air and sea. Known for the Cellular Jail National Memorial and nearby beaches, and the base for ferries to Havelock and Neil.",
  quickAnswer:
    "Port Blair (Sri Vijaya Puram) is the islands' capital and where most trips begin. It is worth time for the Cellular Jail National Memorial and its evening light and sound show, a boat trip to Ross Island and a sunset at Chidiyatapu. It is also the hub for ferries to Havelock and Neil.",
  blocks: [
    placeKeyFacts({
      nearest: AIRPORT,
      reach: `By air to ${AIRPORT}, or by passenger ship from mainland ports. ${todo("current flight routes, ship routes and frequency")}`,
    }),
    bestTime("Port Blair"),
    {
      type: "how_to_reach",
      heading: "How do I reach Port Blair?",
      data: {
        options: [
          { mode: "flight", title: "By air", text: `Flights land at ${AIRPORT}. ${todo("cities with direct flights and typical flight time")}` },
          { mode: "ferry", title: "By ship", text: `Passenger ships connect Port Blair with mainland ports. ${todo("ports, operator, frequency and voyage time")}` },
        ],
      },
    },
    {
      type: "getting_around",
      heading: "How do I get around Port Blair?",
      data: {
        options: [
          { mode: "road", title: "Taxi and auto-rickshaw", text: `Taxis and auto-rickshaws run around town and to the jetties. ${todo("typical fares and whether meters are used")}` },
          { mode: "road", title: "Bus", text: todo("local bus routes useful to visitors") },
        ],
      },
    },
    whereToStay("Port Blair"),
    {
      type: "tips",
      heading: "Tips for Port Blair",
      data: {
        items: [
          "Keep a buffer day before your flight home: ferries can be delayed or cancelled by weather.",
          `Book the Cellular Jail light and sound show in advance in busy months. ${todo("booking method and show languages")}`,
        ],
      },
    },
  ],
  faqs: [
    faq(
      "Is Port Blair worth visiting?",
      "Yes, for a short stay. It has the Cellular Jail National Memorial, museums and easy boat trips such as Ross Island, and almost every Andaman trip passes through it for flights and ferries.",
    ),
    faq(
      "What is the new name of Port Blair?",
      "Port Blair was officially renamed Sri Vijaya Puram in 2024. Both names are in use, so tickets, maps and signs may show either.",
    ),
    faq(
      "How many days should I spend in Port Blair?",
      `${todo("recommended number of days in Port Blair")} Allow time for the Cellular Jail, a Ross Island trip and a sunset at Chidiyatapu.`,
    ),
    faq(
      "How do I get from Port Blair airport to the ferry jetty?",
      `By taxi or auto-rickshaw. ${todo("distance, travel time and which jetty each ferry operator uses")}`,
    ),
    faq(
      "What should I not miss in Port Blair?",
      "The Cellular Jail National Memorial and its light and sound show, a boat trip to Ross Island and the sunset at Chidiyatapu are the usual highlights. Corbyn's Cove is a beach close to town.",
    ),
    ...commonFaqs("Port Blair"),
  ],
};

const havelock: DestinationSeed = {
  kind: "place",
  slug: "havelock-island",
  name: "Havelock Island",
  displayName: "Havelock Island (Swaraj Dweep)",
  altNames: ["Swaraj Dweep", "Havelock"],
  sortOrder: 2,
  tags: ["beaches", "scuba-snorkelling", "relaxation", "photography"],
  summary:
    "A popular beach island reached by ferry from Port Blair, known for Radhanagar Beach, Elephant Beach, snorkelling and scuba diving.",
  quickAnswer:
    "Havelock Island (Swaraj Dweep) is worth visiting for its beaches and clear water. Radhanagar Beach is known for white sand and sunsets, Elephant Beach for snorkelling, and the island is a popular place to try scuba diving. It is reached by ferry from Port Blair and pairs well with nearby Neil Island.",
  blocks: [
    placeKeyFacts({
      nearest: `${AIRPORT}, then a ferry`,
      reach: `By ferry from Port Blair; ferries also link Havelock with Neil Island. ${todo("operators, crossing times and booking rules")}`,
    }),
    bestTime("Havelock Island"),
    {
      type: "how_to_reach",
      heading: "How do I reach Havelock from Port Blair?",
      data: {
        intro: "Havelock has no airport, so every visitor arrives by sea.",
        options: [
          { mode: "ferry", title: "Government ferry", text: todo("routes, crossing time, booking method and how far ahead tickets sell out") },
          { mode: "ferry", title: "Private ferry", text: todo("operators, crossing time and booking method") },
        ],
      },
    },
    {
      type: "getting_around",
      heading: "How do I get around Havelock?",
      data: {
        options: [
          { mode: "road", title: "Scooter rental", text: todo("rental rules, licence requirements and typical daily price") },
          { mode: "road", title: "Taxi and auto-rickshaw", text: todo("typical fares between the jetty and the main beaches") },
          { mode: "road", title: "Bus", text: todo("local bus routes and frequency") },
        ],
      },
    },
    whereToStay("Havelock Island"),
    {
      type: "tips",
      heading: "Tips for Havelock",
      data: {
        items: [
          `Dive or snorkel with a certified operator and ask about their safety record. ${todo("certifications to look for (e.g. PADI or SSI)")}`,
          `Plan scuba diving early in your trip: you must not fly soon after diving. ${todo("recommended no-fly interval after diving")}`,
          "Swim only where it is permitted and follow lifeguards' flags and instructions.",
        ],
      },
    },
  ],
  faqs: [
    faq(
      "Is Havelock Island worth visiting?",
      "Yes, it is the island most Andaman itineraries include. Visitors come for Radhanagar Beach, snorkelling and scuba diving, and a relaxed pace once the day-trippers leave.",
    ),
    faq(
      "How do I reach Havelock from Port Blair?",
      `By ferry: government and private ferries cross from Port Blair. ${todo("operators, crossing times and how far ahead to book")}`,
    ),
    faq(
      "Which is better, Havelock or Neil Island?",
      "They suit different trips. Havelock has more beaches, dive centres and places to stay, while Neil is smaller and quieter; many itineraries visit both.",
    ),
    faq(
      "How many days do I need in Havelock?",
      `${todo("recommended number of days in Havelock")} Add an extra day if you plan to dive, because sea conditions can cancel boat trips.`,
    ),
    faq(
      "Can beginners try scuba diving in Havelock?",
      `Dive centres in Havelock offer introductory dives for people who have never dived. ${todo("minimum age, health requirements and whether swimming is required")}`,
    ),
    faq(
      "How do I get to Elephant Beach?",
      `By boat, or on foot along a forest trail. ${todo("whether the trail is open, boat booking rules and timings")}`,
    ),
    ...commonFaqs("Havelock Island"),
  ],
};

const neil: DestinationSeed = {
  kind: "place",
  slug: "neil-island",
  name: "Neil Island",
  displayName: "Neil Island (Shaheed Dweep)",
  altNames: ["Shaheed Dweep", "Neil"],
  sortOrder: 3,
  tags: ["beaches", "relaxation", "nature"],
  summary:
    "A small, quieter island near Havelock, known for Laxmanpur, Bharatpur and Sitapur beaches and the Natural Bridge rock formation.",
  quickAnswer:
    "Neil Island (Shaheed Dweep) is worth a visit for a slower pace than Havelock. Its main sights are the Natural Bridge rock formation, sunset at Laxmanpur Beach, sunrise at Sitapur Beach and the calm water at Bharatpur Beach. Ferries connect it with Port Blair and Havelock.",
  blocks: [
    placeKeyFacts({
      nearest: `${AIRPORT}, then a ferry`,
      reach: `By ferry from Port Blair or Havelock. ${todo("operators, crossing times and booking rules")}`,
    }),
    bestTime("Neil Island"),
    {
      type: "how_to_reach",
      heading: "How do I reach Neil Island?",
      data: {
        options: [
          { mode: "ferry", title: "From Port Blair", text: todo("operators, crossing time and booking method") },
          { mode: "ferry", title: "From Havelock", text: todo("operators, crossing time and booking method") },
        ],
      },
    },
    {
      type: "getting_around",
      heading: "How do I get around Neil Island?",
      data: {
        options: [
          { mode: "road", title: "Bicycle and scooter rental", text: todo("rental availability, rules and typical prices") },
          { mode: "road", title: "Auto-rickshaw", text: todo("typical fares between the jetty and the beaches") },
        ],
      },
    },
    whereToStay("Neil Island"),
    {
      type: "tips",
      heading: "Tips for Neil Island",
      data: {
        items: [
          `Visit the Natural Bridge at low tide, when you can walk around the rocks. ${todo("where to check tide times")}`,
          "Wear reef-safe footwear on rocky shores and do not touch or stand on coral.",
        ],
      },
    },
  ],
  faqs: [
    faq(
      "Is Neil Island worth visiting?",
      "Yes, if you enjoy quiet beaches. It is smaller and calmer than Havelock, with the Natural Bridge, sunrise at Sitapur and sunset at Laxmanpur as its best-known sights.",
    ),
    faq(
      "How do I reach Neil Island from Havelock?",
      `By ferry. ${todo("operators, crossing time and how far ahead to book")}`,
    ),
    faq(
      "How many days do I need on Neil Island?",
      todo("recommended number of days on Neil Island, and whether a day trip is practical"),
    ),
    faq(
      "When should I see the Natural Bridge?",
      `Go at low tide, when the rocks around the bridge are exposed. ${todo("where to check tide times locally")}`,
    ),
    faq(
      "How do I get around Neil Island?",
      `Bicycles, scooters and auto-rickshaws are the usual options. ${todo("availability and typical prices")}`,
    ),
    ...commonFaqs("Neil Island"),
  ],
};

const baratang: DestinationSeed = {
  kind: "place",
  slug: "baratang-island",
  name: "Baratang Island",
  altNames: ["Baratang"],
  sortOrder: 4,
  tags: ["nature", "adventure"],
  summary:
    "An island north of Port Blair, reached by road and vehicle ferry, known for limestone caves reached by boat through mangrove creeks, a mud volcano and Parrot Island.",
  quickAnswer:
    "Baratang Island is a long trip from Port Blair for travellers interested in nature. The main sights are limestone caves reached by boat through mangrove creeks, a small mud volcano and the parrots of Parrot Island at dusk. The road passes through the Jarawa Tribal Reserve, where strict rules apply.",
  blocks: [
    placeKeyFacts({
      nearest: AIRPORT,
      reach: `By road from Port Blair, with a vehicle ferry crossing. ${todo("convoy rules, timings and travel time")}`,
      permits: todo("entry or permit rules for the limestone caves and the road through the Jarawa Tribal Reserve"),
    }),
    bestTime("Baratang Island"),
    {
      type: "how_to_reach",
      heading: "How do I reach Baratang from Port Blair?",
      data: {
        options: [
          { mode: "road", title: "By road", text: `Tour vehicles and buses drive north from Port Blair. ${todo("departure times, convoy rules and travel time")}` },
          { mode: "boat", title: "To the limestone caves", text: `A boat through mangrove creeks, followed by a walk. ${todo("boat timings, fees and walking distance")}` },
        ],
      },
    },
    {
      type: "tips",
      heading: "Tips for Baratang",
      data: {
        items: [
          `On the road through the Jarawa Tribal Reserve, do not stop, photograph, film or offer anything to anyone. ${todo("current rules and penalties from the A&N Administration")}`,
          "Wear comfortable shoes for the walk to the caves and carry water.",
          `Start early: the trip from Port Blair takes most of a day. ${todo("typical door-to-door time")}`,
        ],
      },
    },
  ],
  faqs: [
    faq(
      "Is Baratang Island worth visiting?",
      "It is worth it if you enjoy nature and do not mind a long day. The boat ride through mangrove creeks to the limestone caves is the highlight.",
    ),
    faq(
      "How do I reach Baratang from Port Blair?",
      `By road, with a vehicle ferry crossing; most visitors join a tour. ${todo("departure times, convoy rules and travel time")}`,
    ),
    faq(
      "Can I visit Baratang as a day trip?",
      `Most visitors go as a day trip from Port Blair. ${todo("whether an overnight stay is needed to see Parrot Island at dusk")}`,
    ),
    faq(
      "What are the rules on the road through the Jarawa Tribal Reserve?",
      `Photographing, filming, stopping and interacting with the Jarawa people are prohibited. ${todo("current rules and penalties, with the official source")}`,
    ),
    faq(
      "What should I bring to the Baratang limestone caves?",
      "Comfortable walking shoes, water and a torch or phone light. The path can be uneven, so take care inside the caves.",
    ),
    ...commonFaqs("Baratang Island"),
  ],
};

const ross: DestinationSeed = {
  kind: "place",
  slug: "ross-island",
  name: "Ross Island",
  displayName: "Ross Island (Netaji Subhas Chandra Bose Dweep)",
  altNames: ["Netaji Subhas Chandra Bose Dweep"],
  sortOrder: 5,
  tags: ["history", "photography"],
  summary:
    "A small island off Port Blair that was once the British administrative headquarters. Its ruins, overgrown by trees, make a popular short boat trip.",
  quickAnswer:
    "Ross Island (Netaji Subhas Chandra Bose Dweep) is worth a short trip from Port Blair to walk among the ruins of the former British administrative headquarters, now overgrown by trees, with deer and peacocks roaming freely. Boats leave from Port Blair; check timings and closed days before you go.",
  blocks: [
    placeKeyFacts({
      nearest: `${AIRPORT}, then a boat from Port Blair`,
      reach: `By boat from Port Blair. ${todo("departure point, timings and closed days")}`,
    }),
    bestTime("Ross Island"),
    {
      type: "how_to_reach",
      heading: "How do I reach Ross Island?",
      data: {
        options: [
          { mode: "boat", title: "Boat from Port Blair", text: todo("departure jetty, timings, fares and closed days") },
        ],
      },
    },
    {
      type: "tips",
      heading: "Tips for Ross Island",
      data: {
        items: [
          "Wear comfortable shoes: the island is explored on foot.",
          "Do not feed the animals.",
          todo("whether there is a light and sound show on the island, and its timings"),
        ],
      },
    },
  ],
  faqs: [
    faq(
      "Is Ross Island worth visiting?",
      "Yes, it is an easy trip from Port Blair and one of the most atmospheric historical sites in the islands, with colonial-era ruins overgrown by trees.",
    ),
    faq(
      "What is the new name of Ross Island?",
      "Ross Island was renamed Netaji Subhas Chandra Bose Dweep in 2018. Both names are in use.",
    ),
    faq(
      "How do I get to Ross Island?",
      `By boat from Port Blair. ${todo("departure point, timings, fares and closed days")}`,
    ),
    faq(
      "How long should I spend on Ross Island?",
      todo("typical time needed on Ross Island, including boat transfers"),
    ),
    faq(
      "Is Ross Island suitable for older travellers?",
      `The island is explored on foot along paths that include slopes. ${todo("whether buggies or other mobility help is available")}`,
    ),
    ...commonFaqs("Ross Island"),
  ],
};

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
      tags: ["beaches", "scuba-snorkelling", "history", "nature"],
      summary:
        "An island chain between the Bay of Bengal and the Andaman Sea and a Union Territory of India, known for beaches, coral reefs and colonial-era history.",
      quickAnswer:
        "The Andaman Islands are worth visiting for clear-water beaches, snorkelling and scuba diving, and the history of Port Blair's Cellular Jail. Most trips start in Port Blair (Sri Vijaya Puram) and continue by ferry to Havelock Island (Swaraj Dweep) and Neil Island (Shaheed Dweep). Plan ferry days carefully: crossings depend on the weather.",
      blocks: [
        {
          type: "key_facts",
          heading: "Key facts at a glance",
          data: {
            rows: [
              { label: "Best time to visit", value: todo("best months, monsoon and cyclone season") },
              { label: "Ideal trip length", value: todo("recommended trip length for first-time visitors") },
              { label: "Main airport", value: AIRPORT },
              { label: "Getting between islands", value: `Government and private ferries. ${todo("main routes, operators and booking rules")}` },
              { label: "Budget per day", value: todo("typical daily budget range in INR, with source and date") },
              { label: "Permits", value: todo("permit rules for Indian and foreign nationals, restricted areas and tribal reserves") },
            ],
          },
        },
        bestTime("the Andaman Islands"),
      ],
      faqs: [
        faq(
          "Is the Andaman Islands trip worth it?",
          "For beaches, clear water and diving, yes. The islands also have important colonial and freedom-struggle history, especially at the Cellular Jail in Port Blair.",
        ),
        faq(
          "Which islands should I visit on a first trip?",
          "Most first trips combine Port Blair (Sri Vijaya Puram), Havelock Island (Swaraj Dweep) and Neil Island (Shaheed Dweep). Ross Island and Baratang are popular trips from Port Blair.",
        ),
        faq(
          "How many days are enough for the Andaman Islands?",
          `${todo("recommended trip length for first-time visitors")} Leave room for ferry crossings and a buffer day for weather.`,
        ),
        faq(
          "How do I travel between the Andaman islands?",
          `By government or private ferry. ${todo("main routes, operators, crossing times and how far ahead to book")}`,
        ),
        ...commonFaqs("the Andaman Islands").slice(0, 2),
      ],
      children: [portBlair, havelock, neil, baratang, ross],
    },
  ],
};
