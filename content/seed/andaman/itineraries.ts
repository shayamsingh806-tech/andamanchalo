import { todo } from "@/lib/content/todo";
import type { FaqSeed, ItineraryTemplateSeed } from "../types";

/**
 * Sample itineraries (2, 3 and 5 days) shown on place pages and at
 * /itineraries. Item order is the plan; times and costs are left unset
 * (TODO-VERIFY) until ferry schedules are verified.
 */

const REGION = "andaman-and-nicobar-islands";
const faq = (question: string, answer: string): FaqSeed => ({ question, answer });
const bufferTip = "Keep a buffer before your flight home: ferries can be delayed or cancelled by weather.";

export const andamanItineraries: ItineraryTemplateSeed[] = [
  {
    slug: "2-days-in-port-blair",
    title: "2 Days in Port Blair: History, Ross Island and Sunset",
    region: REGION,
    days: 2,
    travellerTypes: ["solo", "couple", "family", "friends"],
    tags: ["history", "photography"],
    summary:
      "A short Andaman trip based in Port Blair (Sri Vijaya Puram): the Cellular Jail and its light and sound show, Ross Island and a sunset at Chidiyatapu.",
    quickAnswer:
      "With 2 days in the Andamans, stay in Port Blair (Sri Vijaya Puram) and avoid ferry days. Spend day 1 at the Cellular Jail National Memorial and its evening light and sound show, and day 2 on a boat trip to Ross Island, followed by sunset at Chidiyatapu.",
    blocks: [
      {
        type: "tips",
        heading: "Tips for this itinerary",
        data: { items: ["Book the light and sound show ahead in busy months.", todo("Ross Island boat timings and closed days")] },
      },
    ],
    faqs: [
      faq("Is 2 days enough for the Andaman Islands?", "Two days is enough for Port Blair's main sights, but not for Havelock or Neil. If you can, add days for the islands."),
    ],
    items: [
      { day: 1, slot: "morning", title: "Arrive in Port Blair", notes: "Check in and rest after your flight." },
      { day: 1, slot: "afternoon", poi: "cellular-jail" },
      { day: 1, slot: "evening", poi: "port-blair/light-and-sound-show" },
      { day: 2, slot: "morning", transfer: "port-blair>ross-island" },
      { day: 2, slot: "morning", poi: "ross-island-ruins" },
      { day: 2, slot: "afternoon", transfer: "ross-island>port-blair" },
      { day: 2, slot: "evening", poi: "chidiyatapu", notes: "Arrive in the late afternoon to walk before sunset." },
    ],
  },
  {
    slug: "3-days-port-blair-and-havelock",
    title: "3 Days in Andaman: Port Blair and Havelock",
    region: REGION,
    days: 3,
    travellerTypes: ["couple", "honeymoon", "friends", "solo"],
    tags: ["beaches", "history"],
    summary:
      "Three days covering Port Blair's history and the beaches of Havelock Island (Swaraj Dweep), with one ferry each way.",
    quickAnswer:
      "In 3 days, spend the first day in Port Blair (Sri Vijaya Puram) at the Cellular Jail, take the ferry to Havelock Island (Swaraj Dweep) on day 2 for Radhanagar Beach at sunset, and see Kalapathar Beach at sunrise on day 3 before the ferry back.",
    blocks: [
      {
        type: "tips",
        heading: "Tips for this itinerary",
        data: { items: [bufferTip, todo("ferry timings that make a day-3 return work")] },
      },
    ],
    faqs: [
      faq("Is 3 days enough for Port Blair and Havelock?", "It is enough for the highlights if ferries run on time, but it leaves no spare day for weather. Add a day if you can."),
    ],
    items: [
      { day: 1, slot: "morning", title: "Arrive in Port Blair" },
      { day: 1, slot: "afternoon", poi: "cellular-jail" },
      { day: 1, slot: "evening", poi: "port-blair/light-and-sound-show" },
      { day: 2, slot: "morning", transfer: "port-blair>havelock-island" },
      { day: 2, slot: "evening", poi: "radhanagar-beach", notes: "Stay for sunset." },
      { day: 3, slot: "morning", poi: "kalapathar-beach", notes: "Go early for sunrise." },
      { day: 3, slot: "afternoon", transfer: "havelock-island>port-blair" },
    ],
  },
  {
    slug: "5-days-port-blair-havelock-neil",
    title: "5 Days in Andaman: Port Blair, Havelock and Neil",
    region: REGION,
    days: 5,
    travellerTypes: ["couple", "honeymoon", "family", "friends"],
    tags: ["beaches", "scuba-snorkelling", "history"],
    summary:
      "The classic first Andaman trip: Port Blair (Sri Vijaya Puram), two days on Havelock Island (Swaraj Dweep) and a day on Neil Island (Shaheed Dweep).",
    quickAnswer:
      "Five days covers the classic Andaman route: Port Blair (Sri Vijaya Puram) for the Cellular Jail, two days on Havelock Island (Swaraj Dweep) for Radhanagar Beach and snorkelling or diving, then Neil Island (Shaheed Dweep) for the Natural Bridge and sunset before returning to Port Blair.",
    blocks: [
      {
        type: "tips",
        heading: "Tips for this itinerary",
        data: {
          items: [
            "Dive on day 3, not later: you should not fly soon after diving.",
            bufferTip,
            todo("ferry timings for Havelock to Neil and Neil to Port Blair"),
          ],
        },
      },
    ],
    faqs: [
      faq("Is 5 days enough for the Andaman Islands?", "Five days is enough for Port Blair, Havelock and Neil at a comfortable pace. Add a buffer day if your flight home is early."),
      faq("Should I visit Havelock or Neil first?", "Either works; ferry timings usually decide. Visiting Havelock first leaves Neil's quieter beaches for the end of the trip."),
    ],
    items: [
      { day: 1, slot: "morning", title: "Arrive in Port Blair" },
      { day: 1, slot: "afternoon", poi: "corbyns-cove-beach" },
      { day: 1, slot: "evening", poi: "cellular-jail", notes: "Combine with the light and sound show." },
      { day: 2, slot: "morning", transfer: "port-blair>havelock-island" },
      { day: 2, slot: "evening", poi: "radhanagar-beach", notes: "Stay for sunset." },
      { day: 3, slot: "morning", poi: "havelock-island/scuba-diving", notes: "Or snorkel at Elephant Beach if you prefer not to dive." },
      { day: 3, slot: "afternoon", poi: "elephant-beach" },
      { day: 4, slot: "morning", transfer: "havelock-island>neil-island" },
      { day: 4, slot: "afternoon", poi: "natural-bridge", notes: "Check tide times: go at low tide." },
      { day: 4, slot: "evening", poi: "laxmanpur-beach", notes: "Sunset." },
      { day: 5, slot: "morning", poi: "sitapur-beach", notes: "Sunrise." },
      { day: 5, slot: "afternoon", transfer: "neil-island>port-blair" },
    ],
  },
];
