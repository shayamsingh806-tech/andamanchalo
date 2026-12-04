import { rt } from "@/lib/content/rich-text";
import { todo } from "@/lib/content/todo";
import { andamanPlace as place, routes } from "@/lib/routes";
import type { FaqSeed, GuideSeed } from "../types";

/**
 * Planning guides linked from the main menu. H2s are the questions travellers
 * ask (AEO), each followed by a short direct answer. Everything time- or
 * price-sensitive is a TODO-VERIFY placeholder.
 */

const faq = (question: string, answer: string): FaqSeed => ({ question, answer });
const REGION = "andaman-and-nicobar-islands";

export const andamanGuides: GuideSeed[] = [
  {
    slug: "best-time-to-visit-andaman",
    title: "Best Time to Visit the Andaman Islands",
    category: "planning",
    primaryDestination: REGION,
    destinations: ["port-blair", "havelock-island", "neil-island"],
    tags: ["beaches", "scuba-snorkelling"],
    summary:
      "When to go to the Andaman Islands for calm seas, diving and fewer crowds, and what the monsoon means for ferries and water activities.",
    quickAnswer:
      "The best time to visit the Andaman Islands depends on what you want to do: calm seas matter most for ferries, snorkelling and diving. The monsoon brings rough seas that can cancel boats. Check month-by-month conditions below and always keep a buffer day for weather.",
    blocks: [
      {
        type: "key_takeaways",
        heading: "Key takeaways",
        data: {
          items: [
            `Calm-sea months: ${todo("months with the calmest seas, with source")}`,
            `Monsoon: ${todo("monsoon months and how often ferries are cancelled")}`,
            "Keep at least one buffer day before your flight home, whatever the season.",
            "Book ferries and stays early for peak holidays.",
          ],
        },
      },
      {
        type: "best_time",
        heading: "Month-by-month: weather, crowds and sea conditions",
        data: { months: [], todo: todo("month-by-month weather, crowd levels and sea conditions, with sources (IMD)") },
      },
    ],
    body: rt.doc(
      rt.h2("When is the best time to visit the Andaman Islands?"),
      rt.p(
        "Go when the sea is calm, because almost every trip depends on ferries and boats. ",
        todo("best months, with source (IMD climate data)"),
      ),
      rt.h2("Is it worth visiting the Andamans in the monsoon?"),
      rt.p(
        "It can be, if you are flexible: there are fewer visitors, but rough seas can cancel ferries and water activities at short notice. ",
        todo("monsoon months and typical disruption"),
      ),
      rt.h2("When is the best time for scuba diving and snorkelling?"),
      rt.p(
        "Visibility and calm water matter most, so dive in the calmer months and early in the day. ",
        todo("best diving months and typical visibility, from dive centres"),
      ),
      rt.p("See ", rt.link("scuba diving in Havelock", routes.activity("havelock-island", "scuba-diving")), " for what to expect."),
      rt.h2("When is the Andamans busiest?"),
      rt.p(
        "Indian school holidays and the year-end festive season are usually the busiest times, when ferries and hotels sell out first. ",
        todo("peak months and how far ahead to book"),
      ),
    ),
    faqs: [
      faq("Which month is best for the Andaman Islands?", todo("best months to visit, with source")),
      faq("Can I visit the Andamans in the monsoon?", `Yes, but ferries and boat trips may be cancelled when the sea is rough. ${todo("monsoon months")} Keep spare days in your plan.`),
      faq("When is the cheapest time to visit the Andamans?", todo("off-season months and typical price differences, with source and date")),
    ],
  },
  {
    slug: "how-to-reach-andaman",
    title: "How to Reach the Andaman Islands",
    category: "planning",
    primaryDestination: REGION,
    destinations: ["port-blair"],
    summary:
      "How to get to the Andaman Islands by air or sea, and how to travel on from Port Blair (Sri Vijaya Puram) to Havelock and Neil.",
    quickAnswer:
      "Most travellers reach the Andaman Islands by flying to Veer Savarkar International Airport in Port Blair (Sri Vijaya Puram). Passenger ships also sail from mainland ports, but take much longer. From Port Blair, government and private ferries continue to Havelock Island (Swaraj Dweep) and Neil Island (Shaheed Dweep).",
    blocks: [
      {
        type: "key_takeaways",
        heading: "Key takeaways",
        data: {
          items: [
            "Flying to Port Blair is the quickest way to reach the islands.",
            `Passenger ships sail from mainland ports. ${todo("ports, frequency and voyage time")}`,
            "Havelock and Neil have no airport: you continue by ferry.",
            "Don't plan a ferry and a flight on the same day if you can avoid it.",
          ],
        },
      },
      {
        type: "how_to_reach",
        heading: "Ways to reach the Andaman Islands",
        data: {
          options: [
            { mode: "flight", title: "By air", text: `To Veer Savarkar International Airport, Port Blair. ${todo("cities with direct flights and typical flight time")}` },
            { mode: "ferry", title: "By ship", text: `Passenger ships from mainland ports. ${todo("ports, operator, frequency, voyage time and booking")}` },
          ],
        },
      },
    ],
    body: rt.doc(
      rt.h2("How do I reach the Andaman Islands from mainland India?"),
      rt.p(
        "Fly to Port Blair (Sri Vijaya Puram): it is the only practical way for most short trips. ",
        todo("cities with direct flights and typical flight time"),
      ),
      rt.h2("Can I reach the Andamans by ship?"),
      rt.p(
        "Yes, passenger ships sail between mainland ports and Port Blair, but the voyage takes days rather than hours and sailings are infrequent. ",
        todo("ports, frequency, voyage time and booking method"),
      ),
      rt.h2("How do I get from Port Blair to Havelock and Neil?"),
      rt.p(
        "By government or private ferry. Book ahead in busy months and keep a buffer, because crossings depend on the weather. ",
        todo("operators, crossing times and booking rules"),
      ),
      rt.ul(
        [rt.link("Port Blair (Sri Vijaya Puram) travel guide", place("port-blair"))],
        [rt.link("Havelock Island (Swaraj Dweep) travel guide", place("havelock-island"))],
        [rt.link("Neil Island (Shaheed Dweep) travel guide", place("neil-island"))],
      ),
    ),
    faqs: [
      faq("Which airport do I fly to for the Andaman Islands?", "Veer Savarkar International Airport in Port Blair (Sri Vijaya Puram)."),
      faq("Is there a flight to Havelock Island?", `Havelock has no airport; most visitors take a ferry from Port Blair. ${todo("whether any seaplane or helicopter service currently operates")}`),
      faq("How long is the ferry from Port Blair to Havelock?", todo("crossing time by government and private ferry, with source")),
    ],
  },
  {
    slug: "andaman-permits",
    title: "Andaman Permits and Entry Rules",
    category: "planning",
    primaryDestination: REGION,
    summary:
      "Who needs a permit for the Andaman Islands, which areas are restricted, and the rules for the Jarawa Tribal Reserve.",
    quickAnswer:
      "Permit rules for the Andaman Islands differ for Indian citizens and foreign nationals, and some islands and tribal reserves are closed to visitors. Rules change from time to time, so check the latest official guidance from the Andaman and Nicobar Administration before you travel.",
    blocks: [
      {
        type: "key_takeaways",
        heading: "Key takeaways",
        data: {
          items: [
            `Indian citizens: ${todo("permit rules for Indian citizens, with official source")}`,
            `Foreign nationals: ${todo("permit rules for foreign nationals, with official source")}`,
            "Tribal reserves are protected: photographing or interacting with tribal people is prohibited.",
            "Check the official rules shortly before you travel; they change.",
          ],
        },
      },
    ],
    body: rt.doc(
      rt.h2("Do Indian citizens need a permit for the Andaman Islands?"),
      rt.p(todo("current rules for Indian citizens, with official source and date")),
      rt.h2("Do foreigners need a permit for the Andaman Islands?"),
      rt.p(todo("current rules for foreign nationals, including any Restricted Area Permit, with official source and date")),
      rt.h2("Which areas are restricted?"),
      rt.p(
        "Some islands and tribal reserves are closed to visitors to protect the indigenous communities who live there. ",
        todo("list of restricted areas, with official source"),
      ),
      rt.h2("What are the rules on the road through the Jarawa Tribal Reserve?"),
      rt.p(
        "On the way to Baratang the road passes through the Jarawa Tribal Reserve. Do not stop, photograph, film or offer anything to anyone. ",
        todo("current rules and penalties, with official source"),
      ),
      rt.p("Planning a day trip? Read the ", rt.link("Baratang Island guide", place("baratang-island")), "."),
    ),
    faqs: [
      faq("Do Indians need a permit to visit the Andaman Islands?", todo("current rules for Indian citizens, with official source")),
      faq("Do foreigners need a permit to visit the Andaman Islands?", todo("current rules for foreign nationals, with official source")),
      faq("Can I photograph the Jarawa people?", "No. Photographing, filming or interacting with the Jarawa people is prohibited by law."),
    ],
  },
  {
    slug: "andaman-trip-budget",
    title: "Andaman Trip Budget: What a Trip Costs",
    category: "planning",
    primaryDestination: REGION,
    summary:
      "How to budget for an Andaman Islands trip: flights, ferries, stays, activities and daily spending, with ways to save.",
    quickAnswer:
      "An Andaman trip budget is mostly flights to Port Blair, inter-island ferries, accommodation and paid activities such as scuba diving. Costs vary a lot by season and how far ahead you book. Use the ranges below as a guide once verified, and add a buffer for weather delays.",
    blocks: [
      {
        type: "key_takeaways",
        heading: "Key takeaways",
        data: {
          items: [
            "Flights, ferries and stays are the biggest costs.",
            "Booking early for peak season usually costs less.",
            "Carry some cash: card payments and ATMs are not available everywhere.",
            `Typical daily budget: ${todo("daily budget ranges in INR for budget, mid-range and luxury travel, with source and date")}`,
          ],
        },
      },
      {
        type: "table",
        heading: "Typical costs",
        data: {
          caption: "Indicative ranges, to be verified",
          columns: ["Item", "Budget", "Mid-range", "Luxury"],
          rows: [
            ["Stay per night", todo("INR range"), todo("INR range"), todo("INR range")],
            ["Ferry, Port Blair to Havelock", todo("INR range"), todo("INR range"), todo("INR range")],
            ["Food per day", todo("INR range"), todo("INR range"), todo("INR range")],
          ],
        },
      },
    ],
    body: rt.doc(
      rt.h2("How much does an Andaman trip cost?"),
      rt.p(todo("typical total cost for a 5-day trip per person, by budget level, with source and date")),
      rt.h2("How can I save money on an Andaman trip?"),
      rt.ul(
        "Travel outside peak holidays when you can.",
        "Book ferries and stays early for busy months.",
        "Share taxis or rent a scooter where it is allowed.",
      ),
      rt.h2("Do I need cash in the Andamans?"),
      rt.p(
        "Carry some cash: network coverage can be patchy, so card machines and UPI do not always work. ",
        todo("ATM availability on Havelock and Neil"),
      ),
      rt.p("Want a plan that fits your budget? See our ", rt.link("sample itineraries", routes.itineraries), "."),
    ),
    faqs: [
      faq("How much does a 5-day Andaman trip cost?", todo("typical cost range per person, with source and date")),
      faq("Is the Andaman trip expensive?", `Costs depend mostly on flights, ferries and where you stay. ${todo("typical ranges")}`),
      faq("Do UPI and cards work in the Andamans?", `Often, but not everywhere: network coverage can be patchy, so carry some cash. ${todo("current coverage")}`),
    ],
  },
];
