import { todo } from "@/lib/content/todo";
import type { BlockSeed, FaqSeed, PoiSeed } from "../types";

/**
 * Attractions (/attractions/[slug]) and activities
 * (/things-to-do/[place]/[activity]). Cautious first drafts: qualitative
 * descriptions only. Timings, fees, durations, distances and operator details
 * are TODO-VERIFY placeholders.
 */

const faq = (question: string, answer: string): FaqSeed => ({ question, answer });

/** Key facts for attraction and activity pages (spec §4, lighter pattern). */
function keyFacts(opts: { reach: string; bestTime?: string; price?: "fee" | "price" }): BlockSeed {
  const priceLabel = opts.price === "price" ? "Price" : "Entry fee";
  return {
    type: "key_facts",
    heading: "Key facts at a glance",
    data: {
      rows: [
        { label: "Timings", value: todo("opening hours and closed days") },
        { label: priceLabel, value: todo(`${priceLabel.toLowerCase()} for Indian and foreign visitors, with source and date`) },
        { label: "Time needed", value: todo("typical time to allow") },
        { label: "Best time", value: opts.bestTime ?? todo("best time of day and season") },
        { label: "How to reach", value: opts.reach },
        { label: "Accessibility", value: todo("step-free access, paths and facilities") },
        { label: "Suitable for", value: todo("suitability for children, older travellers and non-swimmers") },
      ],
    },
  };
}

const whatToExpect = (...items: string[]): BlockSeed => ({
  type: "what_to_expect",
  heading: "What to expect",
  data: { items },
});

const tips = (...items: string[]): BlockSeed => ({ type: "tips", heading: "Tips", data: { items } });

const timingsFaq = (name: string) =>
  faq(`What are the timings of ${name}?`, `${todo(`opening hours and closed days of ${name}`)} Check locally before you go, as timings can change.`);

const feeFaq = (name: string) =>
  faq(`Is there an entry fee for ${name}?`, todo(`entry fee at ${name} for Indian and foreign visitors, with source and date`));

/* ------------------------------------------------------------------------- */
/* Attractions                                                               */
/* ------------------------------------------------------------------------- */

export const attractions: PoiSeed[] = [
  {
    kind: "attraction",
    category: "historical_site",
    place: "port-blair",
    slug: "cellular-jail",
    name: "Cellular Jail National Memorial",
    altNames: ["Cellular Jail", "Kala Pani"],
    bestTimeOfDay: ["morning", "evening"],
    tags: ["history"],
    summary:
      "A colonial-era prison in Port Blair where the British held Indian freedom fighters, now a national memorial with a museum and an evening light and sound show.",
    quickAnswer:
      "The Cellular Jail National Memorial in Port Blair is the most important historical site in the Andaman Islands. Built by the British as a prison for political prisoners, it is remembered as 'Kala Pani'. Visitors walk the cell wings and museum galleries, and many return in the evening for the light and sound show.",
    blocks: [
      keyFacts({ reach: `In Port Blair town, reachable by taxi or auto-rickshaw. ${todo("location relative to the airport and jetty")}` }),
      whatToExpect(
        "Long cell wings radiating from a central tower, with small individual cells.",
        "Museum galleries and memorials to the freedom fighters held here.",
        "An evening light and sound show that tells the jail's history.",
      ),
      tips(
        "Wear comfortable shoes: there are stairs to climb.",
        `Book the light and sound show in advance in busy months. ${todo("booking method, show times and languages")}`,
        "It is a memorial: keep noise down and follow staff instructions.",
      ),
    ],
    faqs: [
      faq(
        "Why is the Cellular Jail famous?",
        "It is where the British imprisoned many Indian freedom fighters in solitary cells. The prison became a symbol of the freedom struggle and is now a national memorial.",
      ),
      timingsFaq("the Cellular Jail"),
      feeFaq("the Cellular Jail"),
      faq(
        "Is the Cellular Jail light and sound show worth it?",
        `Many visitors find it a moving way to learn the jail's history. ${todo("show times, languages and ticket booking")}`,
      ),
    ],
  },
  {
    kind: "attraction",
    category: "beach",
    place: "port-blair",
    slug: "corbyns-cove-beach",
    name: "Corbyn's Cove Beach",
    altNames: ["Corbyn's Cove"],
    bestTimeOfDay: ["morning", "afternoon"],
    tags: ["beaches", "relaxation"],
    summary: "A palm-lined beach close to Port Blair town, convenient for a short beach visit without taking a ferry.",
    quickAnswer:
      "Corbyn's Cove is the beach closest to Port Blair town, lined with coconut palms. It is a convenient stop on an arrival or departure day when there is no time for a ferry to Havelock or Neil. Water sports may be available; check with operators on the day.",
    blocks: [
      keyFacts({ reach: `By taxi or auto-rickshaw from Port Blair town. ${todo("travel time from the town centre")}` }),
      whatToExpect("A curved, palm-lined beach.", todo("facilities on the beach: food stalls, toilets, changing rooms")),
      tips(
        "Swim only where it is permitted and follow lifeguards' instructions.",
        `${todo("whether water sports operate here, and who regulates them")}`,
      ),
    ],
    faqs: [
      faq("Is Corbyn's Cove worth visiting?", "It is worth a short visit if you are in Port Blair and do not have time for the islands. The beaches on Havelock and Neil are usually considered more scenic."),
      faq("Can you swim at Corbyn's Cove?", `${todo("whether swimming is permitted and where")} Follow lifeguards' instructions and posted signs.`),
      timingsFaq("Corbyn's Cove Beach"),
    ],
  },
  {
    kind: "attraction",
    category: "viewpoint",
    place: "port-blair",
    slug: "chidiyatapu",
    name: "Chidiyatapu",
    altNames: ["Chidiya Tapu", "Bird Island"],
    bestTimeOfDay: ["sunset"],
    tags: ["nature", "photography"],
    summary: "A coastal area south of Port Blair known for sunsets, birdwatching and forest walks.",
    quickAnswer:
      "Chidiyatapu, south of Port Blair, is known for its sunsets over the sea and for birdwatching, which gives it the nickname 'Bird Island'. Visitors usually come in the late afternoon, take a forest walk and stay for sunset before driving back to town.",
    blocks: [
      keyFacts({
        reach: `By road from Port Blair. ${todo("travel time and whether buses run")}`,
        bestTime: "Late afternoon, for sunset",
      }),
      whatToExpect("Forest paths and viewpoints over the sea.", "Birdlife, best seen early or late in the day.", "Sunset views over the water."),
      tips("Carry water and insect repellent for forest walks.", `Leave enough time to drive back after sunset. ${todo("road conditions and lighting")}`),
    ],
    faqs: [
      faq("What is Chidiyatapu known for?", "Sunsets and birdwatching. The name means 'bird island', and the forest around it attracts many species."),
      faq("When is the best time to visit Chidiyatapu?", `Late afternoon, so you can walk before sunset. ${todo("seasonal sunset times and any closing time")}`),
      timingsFaq("Chidiyatapu"),
    ],
  },
  {
    kind: "attraction",
    category: "historical_site",
    place: "ross-island",
    slug: "ross-island-ruins",
    name: "Ross Island British-era Ruins",
    displayName: "Ross Island (Netaji Subhas Chandra Bose Dweep) ruins",
    altNames: ["Ross Island ruins"],
    bestTimeOfDay: ["morning", "afternoon"],
    tags: ["history", "photography"],
    summary: "The ruins of the former British administrative headquarters on Ross Island, now overgrown by tree roots.",
    quickAnswer:
      "The ruins on Ross Island (Netaji Subhas Chandra Bose Dweep) are what remains of the British administrative headquarters of the islands. Old buildings are now wrapped in tree roots, and deer and peacocks roam the paths. It is an easy boat trip from Port Blair.",
    blocks: [
      keyFacts({ reach: `By boat from Port Blair. ${todo("departure jetty, timings and closed days")}` }),
      whatToExpect("Roofless colonial buildings overgrown by tree roots.", "Deer and peacocks that roam freely.", "Paths with some slopes, explored on foot."),
      tips("Do not feed the animals.", "Wear comfortable shoes and carry water.", todo("whether buggies or guided tours are available")),
    ],
    faqs: [
      faq("What can you see on Ross Island?", "Ruins of the British administrative headquarters, overgrown by trees, along with deer and peacocks. A short walk covers the main sights."),
      timingsFaq("Ross Island"),
      feeFaq("Ross Island"),
    ],
  },
  {
    kind: "attraction",
    category: "beach",
    place: "havelock-island",
    slug: "radhanagar-beach",
    name: "Radhanagar Beach",
    altNames: ["Beach No. 7"],
    area: "Radhanagar",
    bestTimeOfDay: ["afternoon", "sunset"],
    tags: ["beaches", "photography", "relaxation"],
    summary: "Havelock's best-known beach, with a long stretch of white sand, clear water and sunsets.",
    quickAnswer:
      "Radhanagar Beach (Beach No. 7) on Havelock Island (Swaraj Dweep) is the island's most famous beach, known for its long stretch of white sand, clear water and sunsets. Most visitors come in the late afternoon to swim in the permitted area and stay for the sunset.",
    blocks: [
      keyFacts({
        reach: `By taxi, auto-rickshaw, bus or scooter from Havelock jetty. ${todo("travel time from the jetty")}`,
        bestTime: "Late afternoon, for sunset",
      }),
      whatToExpect("A long, wide beach backed by forest.", "A swimming area watched by lifeguards.", "Crowds around sunset in peak season."),
      tips(
        "Swim only in the permitted area and follow lifeguards' flags and whistles.",
        "Do not leave valuables unattended on the beach.",
        todo("whether changing rooms, lockers and toilets are available"),
      ),
    ],
    faqs: [
      faq("Why is Radhanagar Beach famous?", "For its long white-sand beach, clear water and sunsets. It is the beach most Havelock visitors make time for."),
      faq("Is it safe to swim at Radhanagar Beach?", `Swim only in the permitted area and follow the lifeguards. ${todo("lifeguard hours and any seasonal restrictions")}`),
      timingsFaq("Radhanagar Beach"),
      feeFaq("Radhanagar Beach"),
    ],
  },
  {
    kind: "attraction",
    category: "beach",
    place: "havelock-island",
    slug: "elephant-beach",
    name: "Elephant Beach",
    bestTimeOfDay: ["morning"],
    tags: ["beaches", "scuba-snorkelling"],
    summary: "A Havelock beach reached by boat or a forest trail, popular for snorkelling and water sports.",
    quickAnswer:
      "Elephant Beach on Havelock Island (Swaraj Dweep) is popular for snorkelling and water sports over shallow reefs close to the shore. It is reached by boat or along a forest trail, and is best visited in the morning when the sea is usually calmer.",
    blocks: [
      keyFacts({ reach: `By boat, or on foot along a forest trail. ${todo("boat booking rules, timings and whether the trail is open")}` }),
      whatToExpect("Shallow reefs close to the shore.", "Snorkelling and water-sports operators.", "A busy beach in peak season."),
      tips(
        "Do not touch, stand on or collect coral.",
        "Wear a life jacket while snorkelling if you are not a confident swimmer.",
        todo("whether boats run in rough weather and who regulates them"),
      ),
    ],
    faqs: [
      faq("How do I get to Elephant Beach?", `By boat, or by walking a forest trail. ${todo("boat booking rules, prices and trail status")}`),
      faq("Can non-swimmers snorkel at Elephant Beach?", `Operators usually provide life jackets and guides. ${todo("operator rules for non-swimmers")}`),
      timingsFaq("Elephant Beach"),
    ],
  },
  {
    kind: "attraction",
    category: "beach",
    place: "havelock-island",
    slug: "kalapathar-beach",
    name: "Kalapathar Beach",
    bestTimeOfDay: ["sunrise", "morning"],
    tags: ["beaches", "photography", "relaxation"],
    summary: "A quiet Havelock beach named after the black rocks along its shore, good for sunrise.",
    quickAnswer:
      "Kalapathar Beach on Havelock Island (Swaraj Dweep) is a quiet beach named after the black rocks along its shore. It is a good place for sunrise and a peaceful walk, and is usually less crowded than Radhanagar.",
    blocks: [
      keyFacts({ reach: `By road from Havelock jetty. ${todo("travel time from the jetty")}`, bestTime: "Early morning, for sunrise" }),
      whatToExpect("Black rocks along a pale sandy shore.", "A quieter atmosphere than Radhanagar."),
      tips("Arrive before sunrise for the best light.", todo("whether swimming is permitted and safe here")),
    ],
    faqs: [
      faq("Why is it called Kalapathar Beach?", "Kala pathar means 'black stone', after the dark rocks along the shore."),
      faq("Is Kalapathar Beach good for sunrise?", "Yes, it faces the right way for sunrise and is quiet early in the morning."),
      timingsFaq("Kalapathar Beach"),
    ],
  },
  {
    kind: "attraction",
    category: "beach",
    place: "neil-island",
    slug: "laxmanpur-beach",
    name: "Laxmanpur Beach",
    bestTimeOfDay: ["sunset"],
    tags: ["beaches", "photography"],
    summary: "A Neil Island beach known for sunsets, with the Natural Bridge rock formation nearby.",
    quickAnswer:
      "Laxmanpur Beach on Neil Island (Shaheed Dweep) is the island's sunset point, a wide sandy beach where visitors gather in the late afternoon. The Natural Bridge rock formation is nearby and is best seen at low tide.",
    blocks: [
      keyFacts({ reach: `By road from Neil jetty. ${todo("travel time from the jetty")}`, bestTime: "Late afternoon, for sunset" }),
      whatToExpect("A wide sandy beach facing the sunset.", "Rocky stretches and coral nearby."),
      tips("Wear reef-safe footwear on rocky stretches.", "Do not touch or stand on coral."),
    ],
    faqs: [
      faq("Is Laxmanpur Beach good for sunset?", "Yes, it is the best-known sunset spot on Neil Island."),
      faq("How far is the Natural Bridge from Laxmanpur Beach?", todo("distance and walking route between Laxmanpur Beach and the Natural Bridge")),
      timingsFaq("Laxmanpur Beach"),
    ],
  },
  {
    kind: "attraction",
    category: "beach",
    place: "neil-island",
    slug: "bharatpur-beach",
    name: "Bharatpur Beach",
    bestTimeOfDay: ["morning", "afternoon"],
    tags: ["beaches", "scuba-snorkelling"],
    summary: "A calm, shallow beach near Neil's jetty, popular for swimming, glass-bottom boat rides and snorkelling.",
    quickAnswer:
      "Bharatpur Beach on Neil Island (Shaheed Dweep) has calm, shallow water close to the jetty, which makes it popular for swimming, glass-bottom boat rides and snorkelling. It is a convenient first stop after arriving by ferry.",
    blocks: [
      keyFacts({ reach: `Near Neil jetty, on foot or by auto-rickshaw. ${todo("walking distance from the jetty")}` }),
      whatToExpect("Calm, shallow, clear water.", "Glass-bottom boat and snorkelling operators."),
      tips("Do not touch or stand on coral.", todo("which water activities are permitted and their prices")),
    ],
    faqs: [
      faq("What can you do at Bharatpur Beach?", "Swim in calm water, take a glass-bottom boat ride or go snorkelling with a local operator."),
      faq("Is Bharatpur Beach good for families?", `Its calm, shallow water suits many families. ${todo("lifeguard presence and facilities")}`),
      timingsFaq("Bharatpur Beach"),
    ],
  },
  {
    kind: "attraction",
    category: "beach",
    place: "neil-island",
    slug: "sitapur-beach",
    name: "Sitapur Beach",
    bestTimeOfDay: ["sunrise"],
    tags: ["beaches", "photography"],
    summary: "A beach at the far end of Neil Island, known as its sunrise point.",
    quickAnswer:
      "Sitapur Beach on Neil Island (Shaheed Dweep) is known as the island's sunrise point. It is quiet, with rocky stretches and changing tides, and is best visited early in the morning.",
    blocks: [
      keyFacts({ reach: `By road from Neil jetty. ${todo("travel time from the jetty")}`, bestTime: "Early morning, for sunrise" }),
      whatToExpect("A quiet beach facing the sunrise.", "Rocky areas exposed at low tide."),
      tips("Arrange transport the evening before if you plan to watch the sunrise.", todo("whether swimming is safe here")),
    ],
    faqs: [
      faq("Is Sitapur Beach good for sunrise?", "Yes, it is Neil Island's best-known sunrise spot."),
      faq("Can you swim at Sitapur Beach?", todo("whether swimming is permitted and safe at Sitapur Beach")),
      timingsFaq("Sitapur Beach"),
    ],
  },
  {
    kind: "attraction",
    category: "nature",
    place: "neil-island",
    slug: "natural-bridge",
    name: "Natural Bridge",
    displayName: "Natural Bridge, Neil Island",
    altNames: ["Howrah Bridge"],
    bestTimeOfDay: ["morning", "afternoon"],
    tags: ["nature", "photography"],
    summary: "A natural rock arch on Neil Island's shore, reached across rock pools at low tide.",
    quickAnswer:
      "The Natural Bridge on Neil Island (Shaheed Dweep) is a rock arch formed by the sea, sometimes called 'Howrah Bridge'. It is reached by walking across rocks and tide pools, so it is best visited at low tide, when small marine life is visible in the pools.",
    blocks: [
      keyFacts({ reach: `By road from Neil jetty, then a walk over rocks. ${todo("travel time and walking distance")}`, bestTime: "Low tide" }),
      whatToExpect("A walk over uneven, slippery rocks.", "Tide pools with small marine life."),
      tips(
        `Check tide times before you go. ${todo("where to check tide times locally")}`,
        "Wear shoes with good grip.",
        "Do not lift, touch or remove marine life or coral.",
      ),
    ],
    faqs: [
      faq("When is the best time to see the Natural Bridge?", `At low tide, when you can walk around the rocks. ${todo("where to check tide times")}`),
      faq("Is the Natural Bridge suitable for older travellers?", `The walk is over uneven, slippery rocks, so take care. ${todo("accessibility details")}`),
      feeFaq("the Natural Bridge"),
    ],
  },
  {
    kind: "attraction",
    category: "cave",
    place: "baratang-island",
    slug: "baratang-limestone-caves",
    name: "Baratang Limestone Caves",
    bestTimeOfDay: ["morning"],
    tags: ["nature", "adventure"],
    summary: "Limestone caves on Baratang Island, reached by boat through mangrove creeks and a forest walk.",
    quickAnswer:
      "The limestone caves on Baratang Island are the main reason most travellers make the long trip from Port Blair. The journey is part of the experience: a boat ride through narrow mangrove creeks, then a walk through forest and village land to caves with stalactite and stalagmite formations.",
    blocks: [
      keyFacts({ reach: `By road from Port Blair to Baratang, then a boat and a walk. ${todo("travel time, boat timings and walking distance")}` }),
      whatToExpect("A boat ride through mangrove creeks.", "A walk on an uneven path.", "Cave formations, best seen with a torch."),
      tips("Carry a torch or phone light.", "Wear comfortable shoes.", todo("whether guides are mandatory and fees")),
    ],
    faqs: [
      faq("How do you get to the Baratang limestone caves?", `By road from Port Blair to Baratang, then by boat through mangrove creeks and a short walk. ${todo("timings and fees")}`),
      feeFaq("the Baratang limestone caves"),
      timingsFaq("the Baratang limestone caves"),
    ],
  },
  {
    kind: "attraction",
    category: "nature",
    place: "baratang-island",
    slug: "baratang-mud-volcano",
    name: "Baratang Mud Volcano",
    bestTimeOfDay: ["morning", "afternoon"],
    tags: ["nature"],
    summary: "A small mud volcano on Baratang Island where gas pushes mud up through the ground.",
    quickAnswer:
      "The mud volcano on Baratang Island is a small natural feature where escaping gas pushes cool mud up through the ground. It is modest in size and usually combined with the limestone caves on the same day trip.",
    blocks: [
      keyFacts({ reach: `By road on Baratang Island. ${todo("distance from the jetty and transport options")}` }),
      whatToExpect("A small mound of grey mud, not a fiery volcano.", "A short walk from the road."),
      tips("Set expectations: it is small and not always active.", "Stay on the marked path."),
    ],
    faqs: [
      faq("Is the Baratang mud volcano worth seeing?", "It is a short, unusual stop if you are already visiting the limestone caves. Do not travel to Baratang for it alone."),
      timingsFaq("the Baratang mud volcano"),
    ],
  },
  {
    kind: "attraction",
    category: "wildlife",
    place: "baratang-island",
    slug: "parrot-island",
    name: "Parrot Island",
    bestTimeOfDay: ["sunset"],
    tags: ["nature", "photography"],
    summary: "A mangrove islet near Baratang where large flocks of parrots arrive to roost at dusk.",
    quickAnswer:
      "Parrot Island near Baratang is a small mangrove islet where large flocks of parrots fly in to roost at dusk. Visitors watch from a boat, which usually means staying in or near Baratang for the evening rather than returning to Port Blair the same day.",
    blocks: [
      keyFacts({ reach: `By boat from Baratang. ${todo("boat timings, fares and booking")}`, bestTime: "Dusk" }),
      whatToExpect("A boat ride to the islet in the late afternoon.", "Flocks of parrots arriving at dusk.", "A return trip after dark."),
      tips("Bring binoculars if you have them.", todo("where to stay overnight near Baratang")),
    ],
    faqs: [
      faq("When should I visit Parrot Island?", "At dusk, when the parrots arrive to roost."),
      faq("Can I visit Parrot Island on a day trip from Port Blair?", todo("whether a same-day return to Port Blair is possible after dusk")),
    ],
  },
];

/* ------------------------------------------------------------------------- */
/* Activities                                                                */
/* ------------------------------------------------------------------------- */

const scubaTips = [
  "Choose a certified dive centre and ask about its safety record and equipment.",
  `Do not fly for a while after diving: plan dives early in your trip. ${todo("recommended no-fly interval after diving, with source")}`,
  `Tell the dive centre about any medical conditions. ${todo("medical form and age requirements")}`,
];

export const activities: PoiSeed[] = [
  {
    kind: "activity",
    category: "dive",
    place: "havelock-island",
    slug: "scuba-diving",
    name: "Scuba diving in Havelock",
    bestTimeOfDay: ["morning"],
    tags: ["scuba-snorkelling", "adventure"],
    summary: "Introductory dives and certification courses with dive centres on Havelock Island.",
    quickAnswer:
      "Havelock Island (Swaraj Dweep) is the most popular place in the Andaman Islands to try scuba diving. Dive centres offer introductory dives for beginners with an instructor, as well as certification courses and fun dives for certified divers. Plan dives early in your trip, as you should not fly soon after diving.",
    blocks: [
      keyFacts({ reach: "Dive centres arrange pick-ups or boats from Havelock.", price: "price" }),
      whatToExpect("A safety briefing and equipment fitting.", "A boat or shore entry to the dive site.", "An instructor beside you on an introductory dive."),
      tips(...scubaTips),
    ],
    faqs: [
      faq("Do I need to know swimming for scuba diving in Havelock?", todo("dive centres' swimming requirements for introductory dives")),
      faq("How much does scuba diving cost in Havelock?", todo("current price range for introductory dives and courses, with source and date")),
      faq("How long should I wait to fly after scuba diving?", todo("recommended no-fly interval after diving, with source (e.g. DAN guidelines)")),
    ],
  },
  {
    kind: "activity",
    category: "dive",
    place: "neil-island",
    slug: "scuba-diving",
    name: "Scuba diving in Neil Island",
    bestTimeOfDay: ["morning"],
    tags: ["scuba-snorkelling", "adventure"],
    summary: "Dive centres on Neil Island offer introductory dives and courses at quieter dive sites.",
    quickAnswer:
      "Neil Island (Shaheed Dweep) has a smaller number of dive centres than Havelock and quieter dive sites. Beginners can try an introductory dive with an instructor, and certified divers can join fun dives. As with any diving, plan it early in your trip because you should not fly soon after.",
    blocks: [
      keyFacts({ reach: "Dive centres arrange transfers from Neil.", price: "price" }),
      whatToExpect("A safety briefing and equipment fitting.", "Small groups at quieter sites.", "An instructor beside you on an introductory dive."),
      tips(...scubaTips),
    ],
    faqs: [
      faq("Is scuba diving in Neil Island good?", "Neil has quieter dive sites and fewer divers than Havelock, which some divers prefer."),
      faq("How much does scuba diving cost in Neil Island?", todo("current price range, with source and date")),
    ],
  },
  {
    kind: "activity",
    category: "snorkel",
    place: "havelock-island",
    slug: "snorkelling",
    name: "Snorkelling in Havelock",
    bestTimeOfDay: ["morning"],
    tags: ["scuba-snorkelling"],
    summary: "Snorkelling over shallow reefs at Havelock beaches such as Elephant Beach, usually with a guide.",
    quickAnswer:
      "Snorkelling is the easiest way to see the reefs around Havelock Island (Swaraj Dweep). Most visitors snorkel at Elephant Beach with a local operator, who provides a mask, snorkel, life jacket and guide. Mornings usually have calmer water and better visibility.",
    blocks: [
      keyFacts({ reach: "Operators run trips to Elephant Beach and other sites.", price: "price" }),
      whatToExpect("A mask, snorkel and life jacket from the operator.", "A guide in the water with you.", "Shallow reefs close to the beach."),
      tips("Do not touch or stand on coral.", "Use reef-safe sunscreen or cover up with a rash guard.", todo("operator rules for non-swimmers")),
    ],
    faqs: [
      faq("Where is the best snorkelling in Havelock?", "Elephant Beach is the most popular snorkelling spot on Havelock, with reefs close to the shore."),
      faq("Can non-swimmers snorkel in Havelock?", `Operators usually provide life jackets and a guide. ${todo("operator rules for non-swimmers")}`),
      faq("How much does snorkelling cost in Havelock?", todo("current price range, with source and date")),
    ],
  },
  {
    kind: "activity",
    category: "water_sport",
    place: "havelock-island",
    slug: "sea-walking",
    name: "Sea walking in Havelock",
    bestTimeOfDay: ["morning"],
    tags: ["scuba-snorkelling", "adventure"],
    summary: "Walk on the sea floor wearing a helmet supplied with air, with guides beside you.",
    quickAnswer:
      "Sea walking lets you walk on the sea floor near Havelock Island (Swaraj Dweep) wearing a helmet supplied with air from the surface, with guides beside you. It is an option for people who want to see marine life up close without learning to dive.",
    blocks: [
      keyFacts({ reach: `Operators run sea walks from Havelock. ${todo("where sea walks operate and how to book")}`, price: "price" }),
      whatToExpect("A briefing on hand signals.", "A helmet supplied with air from the boat.", "A short guided walk on the sea floor."),
      tips(todo("age and health restrictions for sea walking"), "Follow the guides' instructions at all times."),
    ],
    faqs: [
      faq("Do I need to know swimming for sea walking?", todo("operators' swimming requirements for sea walking")),
      faq("How much does sea walking cost in Havelock?", todo("current price range, with source and date")),
    ],
  },
  {
    kind: "activity",
    category: "water_sport",
    place: "havelock-island",
    slug: "mangrove-kayaking",
    name: "Mangrove kayaking in Havelock",
    bestTimeOfDay: ["morning", "night"],
    tags: ["nature", "adventure"],
    summary: "Guided kayak trips through Havelock's mangrove creeks.",
    quickAnswer:
      "Guided kayak trips on Havelock Island (Swaraj Dweep) paddle through calm mangrove creeks, a quiet way to see the island's coastal forest. Some operators also run trips after dark, when the water may glow with bioluminescence depending on conditions.",
    blocks: [
      keyFacts({ reach: `Operators arrange meeting points on Havelock. ${todo("meeting points and booking")}`, price: "price" }),
      whatToExpect("A short safety briefing.", "Calm water through narrow mangrove channels.", "A guide leading the group."),
      tips("Wear a life jacket at all times.", "Carry insect repellent.", todo("tide-dependent timings")),
    ],
    faqs: [
      faq("Is mangrove kayaking in Havelock suitable for beginners?", `Guided trips in calm water usually suit beginners. ${todo("operator age limits and requirements")}`),
      faq("Can you see bioluminescence while kayaking in Havelock?", `Some night trips may show bioluminescence, but it depends on conditions and is not guaranteed. ${todo("which operators run night trips")}`),
    ],
  },
  {
    kind: "activity",
    category: "cruise",
    place: "neil-island",
    slug: "glass-bottom-boat-ride",
    name: "Glass-bottom boat ride in Neil Island",
    bestTimeOfDay: ["morning", "afternoon"],
    tags: ["scuba-snorkelling", "nature"],
    summary: "See coral and fish through a glass panel without getting wet, from Bharatpur Beach.",
    quickAnswer:
      "A glass-bottom boat ride at Bharatpur Beach on Neil Island (Shaheed Dweep) lets you see coral and fish through a glass panel in the boat, without getting in the water. It suits non-swimmers, children and older travellers who want to see the reef.",
    blocks: [
      keyFacts({ reach: "Boats leave from Bharatpur Beach, near Neil jetty.", price: "price" }),
      whatToExpect("A short ride over shallow reefs.", "A boatman pointing out marine life.", "Clearer views on calm, sunny days."),
      tips("Go on a calm day for the best visibility.", todo("boat licensing and safety rules")),
    ],
    faqs: [
      faq("Is a glass-bottom boat ride worth it?", "It is a good option for people who do not want to snorkel. Visibility depends on the weather and sea."),
      faq("How much does a glass-bottom boat ride cost in Neil Island?", todo("current price range, with source and date")),
    ],
  },
  {
    kind: "activity",
    category: "show",
    place: "port-blair",
    slug: "light-and-sound-show",
    name: "Cellular Jail light and sound show",
    bestTimeOfDay: ["evening"],
    tags: ["history"],
    summary: "An evening show at the Cellular Jail National Memorial that tells the story of the jail and its prisoners.",
    quickAnswer:
      "The light and sound show at the Cellular Jail National Memorial in Port Blair tells the story of the jail and the freedom fighters held there, using narration, music and lighting on the jail's walls. It runs in the evening and is one of the most popular things to do in Port Blair.",
    blocks: [
      keyFacts({ reach: "Held at the Cellular Jail National Memorial, Port Blair.", price: "price", bestTime: "Evening" }),
      whatToExpect("Open-air seating in the jail courtyard.", "Narration with lighting effects on the building.", todo("show languages and duration")),
      tips(`Book ahead in busy months. ${todo("booking method, show times and languages")}`, "Carry insect repellent."),
    ],
    faqs: [
      faq("What time is the Cellular Jail light and sound show?", todo("current show times and languages")),
      faq("How do I book the Cellular Jail light and sound show?", todo("official booking method")),
    ],
  },
];

export const andamanPois: PoiSeed[] = [...attractions, ...activities];
