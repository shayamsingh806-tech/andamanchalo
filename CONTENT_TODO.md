# Content to verify (`TODO-VERIFY`)

Andaman Chalo never invents facts. Wherever the site needs a real-world fact
(prices, timings, ferry schedules, entry fees, permits, distances, phone
numbers, registrations), the code or seed holds a `TODO-VERIFY:` placeholder
instead, and the item is listed here.

- In **development**, placeholders show as a dashed amber "TODO-VERIFY" chip.
- In **production**, placeholders are hidden, so an unverified value never reaches visitors.
  This covers pages, structured data, meta tags, `llms.txt` and `llms-full.txt`.
- Seeded pages are **drafts**. `npm run db:seed -- --publish` publishes them on
  dev and preview projects only; it refuses on production.
- When you fill one in, replace the placeholder at the location given and note
  the source and the date you checked it.

Section 2 is generated from the seed by `npm run content:todo`.
`tests/unit/content-todo.test.ts` fails if it is out of date, or if a
`business.*` placeholder in `lib/site.ts` is missing from section 1.

## 1. Before launch: business, trust and legal

A production build refuses to run while the items marked **(blocks launch)**
are open: `scripts/predeploy.mts` runs before `next build` and lists them.
Run `npx tsx scripts/predeploy.mts` to see what is left.

### Business details

Location: `lib/site.ts` → `business`. Shown in the footer, contact page, legal
pages and structured data.

- [x] `business.legalName`: "Andaman Chalo" (2026-12-12)
- [ ] `business.address`: registered office address (blocks launch)
- [ ] `business.phone`: customer support phone number (blocks launch)
- [ ] `business.email`: customer support email (blocks launch)
- [ ] `business.supportHours`: support hours (IST) (blocks launch)
- [x] `business.gstin`: `null`, not registered for GST (2026-12-12). Add the GSTIN here once registered.
- [ ] `business.tourismRegistration`: Andaman & Nicobar tourism department registration number, or `null` if none applies (blocks launch)
- [ ] `business.grievanceOfficer` and `business.grievanceEmail`: the person who handles privacy requests under the DPDP Act, and their email (blocks launch)
- [ ] `business.officeCoordinates`: latitude and longitude of the office, for the map on /contact (optional; no map until set)
- [ ] WhatsApp business number: set it in **Admin → Settings → WhatsApp** (or the `NEXT_PUBLIC_WHATSAPP_NUMBER` environment variable, used while the setting is empty). The WhatsApp button stays hidden until one is set.

### About page

Location: `lib/site.ts` → `aboutUs`.

- [x] `aboutUs.story`: drafted on 2026-12-12 from what the site offers (a guide, a trip planner, quotes and bookings). Rewrite it in your own words whenever you like.
- [ ] `aboutUs.founded`, `aboutUs.experience`, `aboutUs.base`: optional, hidden while `null`. These are facts about you, so they're never drafted: the year you started, your experience planning Andaman trips, and where the team is based. They make the page more trustworthy.
- [ ] `aboutUs.teamPhoto`: a real team photo (optional)
- [ ] Team members: add or update author profiles (photo, credentials, bio) in **Admin → Authors**; active authors are listed on /about
- [ ] Licences, association memberships, partners and awards: **Admin → Licences & partners** (only ones you really hold)

### Legal pages (lawyer review)

The privacy policy, terms, cancellation & refund policy and cookie policy are
drafts written from what the code does. A lawyer must review each one, then
set its `review` to `null` and its `updated` date in `lib/trust/pages.ts`.
Each page also has TODO-VERIFY notes in its text for business decisions.

- [ ] Privacy policy, `app/(site)/privacy-policy/page.tsx`: every gap filled in on 2026-12-12 (data in Mumbai, Vercel, Voyage AI, backups at most 7 days, grievance replies within 90 days per DPDP Rules 2025 rule 14(3)). Still to do: the lawyer review (blocks launch), and confirm the **24 months** after which enquiries are anonymised with your accountant, then set the same number in **Admin → Settings → Privacy** on the live site (until then enquiries are kept).
- [ ] Terms, `app/(site)/terms/page.tsx`: agent or principal, payments, liability clause, jurisdiction city (blocks launch)
- [ ] Cancellation & refund policy, `app/(site)/cancellation-refund-policy/page.tsx`: charges, non-refundable items, changes, operator/weather cancellations, refund timeline, no-shows (blocks launch)
- [ ] Cookie policy, `app/(site)/cookie-policy/page.tsx`: review only (blocks launch)
- [ ] How we review and editorial policy: check they describe how your team works, and fill in the notes in `app/(site)/editorial-policy/page.tsx` (recheck frequency, AI drafting, paid placements) (doesn't block launch)

<!-- BEGIN GENERATED: npm run content:todo (edit the seed, not this section) -->

## 2. Seeded content

375 placeholders on 51 seeded pages. Fill one in by editing the seed (or, once a page
is live, in the admin) with the source and the date you checked it; this list updates on the
next `npm run content:todo`. Production hides every placeholder, and a FAQ whose answer still
has one is not shown at all.

| Seed file | Pages | Placeholders |
| --- | ---: | ---: |
| Destinations | 6 | 121 |
| Attractions and activities | 21 | 200 |
| Transfer routes | 16 | 16 |
| Guides | 4 | 33 |
| Itineraries | 3 | 3 |
| Authors | 1 | 2 |

### Destinations

Location: `content/seed/andaman/destinations.ts`

#### Andaman and Nicobar Islands (region)

- **Key facts at a glance (key_facts block) → Best time to visit**: best months, monsoon and cyclone season
- **Key facts at a glance (key_facts block) → Ideal trip length**: recommended trip length for first-time visitors
- **Key facts at a glance (key_facts block) → Getting between islands**: main routes, operators and booking rules
- **Key facts at a glance (key_facts block) → Budget per day**: typical daily budget range in INR, with source and date
- **Key facts at a glance (key_facts block) → Permits**: permit rules for Indian and foreign nationals, restricted areas and tribal reserves
- **When is the best time to visit the Andaman Islands? (best_time block)**: month-by-month weather, crowd levels and sea conditions for the Andaman Islands
- **FAQ: How many days are enough for the Andaman Islands?**: recommended trip length for first-time visitors
- **FAQ: How do I travel between the Andaman islands?**: main routes, operators, crossing times and how far ahead to book
- **FAQ: What is the best time to visit the Andaman Islands?**: best months to visit the Andaman Islands, monsoon and cyclone season
- **FAQ: Do I need a permit to visit the Andaman Islands?**: current permit rules for the Andaman Islands for Indian and foreign nationals

#### Port Blair (Sri Vijaya Puram) (place)

- **Key facts at a glance (key_facts block) → Best time to visit**: best months, monsoon and cyclone season
- **Key facts at a glance (key_facts block) → Ideal duration**: recommended number of days
- **Key facts at a glance (key_facts block) → How to reach**: current flight routes, ship routes and frequency
- **Key facts at a glance (key_facts block) → Budget per day**: typical daily budget range in INR, with source and date
- **Key facts at a glance (key_facts block) → Language**: languages commonly spoken; whether English and Hindi are understood
- **Key facts at a glance (key_facts block) → Network & ATMs**: mobile networks with coverage, internet and ATM availability
- **Key facts at a glance (key_facts block) → Permits**: permit rules for Indian and foreign nationals
- **When is the best time to visit Port Blair? (best_time block)**: month-by-month weather, crowd levels and sea conditions for Port Blair
- **How do I reach Port Blair? (how_to_reach block)**: cities with direct flights and typical flight time
- **How do I reach Port Blair? (how_to_reach block)**: ports, operator, frequency and voyage time
- **How do I get around Port Blair? (getting_around block)**: typical fares and whether meters are used
- **How do I get around Port Blair? (getting_around block)**: local bus routes useful to visitors
- **Where should I stay in Port Blair? (where_to_stay block)**: areas with budget stays
- **Where should I stay in Port Blair? (where_to_stay block)**: what budget stays are like and typical price range
- **Where should I stay in Port Blair? (where_to_stay block)**: areas with mid-range stays
- **Where should I stay in Port Blair? (where_to_stay block)**: what mid-range stays offer and typical price range
- **Where should I stay in Port Blair? (where_to_stay block)**: areas with luxury resorts
- **Where should I stay in Port Blair? (where_to_stay block)**: what luxury stays offer and typical price range
- **Tips for Port Blair (tips block)**: booking method and show languages
- **FAQ: How many days should I spend in Port Blair?**: recommended number of days in Port Blair
- **FAQ: How do I get from Port Blair airport to the ferry jetty?**: distance, travel time and which jetty each ferry operator uses
- **FAQ: What is the best time to visit Port Blair?**: best months to visit Port Blair, monsoon and cyclone season
- **FAQ: Do I need a permit to visit Port Blair?**: current permit rules for Port Blair for Indian and foreign nationals
- **FAQ: Is there mobile network and an ATM in Port Blair?**: mobile networks, internet quality and ATM availability in Port Blair

#### Havelock Island (Swaraj Dweep) (place)

- **Key facts at a glance (key_facts block) → Best time to visit**: best months, monsoon and cyclone season
- **Key facts at a glance (key_facts block) → Ideal duration**: recommended number of days
- **Key facts at a glance (key_facts block) → How to reach**: operators, crossing times and booking rules
- **Key facts at a glance (key_facts block) → Budget per day**: typical daily budget range in INR, with source and date
- **Key facts at a glance (key_facts block) → Language**: languages commonly spoken; whether English and Hindi are understood
- **Key facts at a glance (key_facts block) → Network & ATMs**: mobile networks with coverage, internet and ATM availability
- **Key facts at a glance (key_facts block) → Permits**: permit rules for Indian and foreign nationals
- **When is the best time to visit Havelock Island? (best_time block)**: month-by-month weather, crowd levels and sea conditions for Havelock Island
- **How do I reach Havelock from Port Blair? (how_to_reach block)**: routes, crossing time, booking method and how far ahead tickets sell out
- **How do I reach Havelock from Port Blair? (how_to_reach block)**: operators, crossing time and booking method
- **How do I get around Havelock? (getting_around block)**: rental rules, licence requirements and typical daily price
- **How do I get around Havelock? (getting_around block)**: typical fares between the jetty and the main beaches
- **How do I get around Havelock? (getting_around block)**: local bus routes and frequency
- **Where should I stay in Havelock Island? (where_to_stay block)**: areas with budget stays
- **Where should I stay in Havelock Island? (where_to_stay block)**: what budget stays are like and typical price range
- **Where should I stay in Havelock Island? (where_to_stay block)**: areas with mid-range stays
- **Where should I stay in Havelock Island? (where_to_stay block)**: what mid-range stays offer and typical price range
- **Where should I stay in Havelock Island? (where_to_stay block)**: areas with luxury resorts
- **Where should I stay in Havelock Island? (where_to_stay block)**: what luxury stays offer and typical price range
- **Tips for Havelock (tips block)**: certifications to look for (e.g. PADI or SSI)
- **Tips for Havelock (tips block)**: recommended no-fly interval after diving
- **FAQ: How do I reach Havelock from Port Blair?**: operators, crossing times and how far ahead to book
- **FAQ: How many days do I need in Havelock?**: recommended number of days in Havelock
- **FAQ: Can beginners try scuba diving in Havelock?**: minimum age, health requirements and whether swimming is required
- **FAQ: How do I get to Elephant Beach?**: whether the trail is open, boat booking rules and timings
- **FAQ: What is the best time to visit Havelock Island?**: best months to visit Havelock Island, monsoon and cyclone season
- **FAQ: Do I need a permit to visit Havelock Island?**: current permit rules for Havelock Island for Indian and foreign nationals
- **FAQ: Is there mobile network and an ATM in Havelock Island?**: mobile networks, internet quality and ATM availability in Havelock Island

#### Neil Island (Shaheed Dweep) (place)

- **Key facts at a glance (key_facts block) → Best time to visit**: best months, monsoon and cyclone season
- **Key facts at a glance (key_facts block) → Ideal duration**: recommended number of days
- **Key facts at a glance (key_facts block) → How to reach**: operators, crossing times and booking rules
- **Key facts at a glance (key_facts block) → Budget per day**: typical daily budget range in INR, with source and date
- **Key facts at a glance (key_facts block) → Language**: languages commonly spoken; whether English and Hindi are understood
- **Key facts at a glance (key_facts block) → Network & ATMs**: mobile networks with coverage, internet and ATM availability
- **Key facts at a glance (key_facts block) → Permits**: permit rules for Indian and foreign nationals
- **When is the best time to visit Neil Island? (best_time block)**: month-by-month weather, crowd levels and sea conditions for Neil Island
- **How do I reach Neil Island? (how_to_reach block)**: operators, crossing time and booking method
- **How do I get around Neil Island? (getting_around block)**: rental availability, rules and typical prices
- **How do I get around Neil Island? (getting_around block)**: typical fares between the jetty and the beaches
- **Where should I stay in Neil Island? (where_to_stay block)**: areas with budget stays
- **Where should I stay in Neil Island? (where_to_stay block)**: what budget stays are like and typical price range
- **Where should I stay in Neil Island? (where_to_stay block)**: areas with mid-range stays
- **Where should I stay in Neil Island? (where_to_stay block)**: what mid-range stays offer and typical price range
- **Where should I stay in Neil Island? (where_to_stay block)**: areas with luxury resorts
- **Where should I stay in Neil Island? (where_to_stay block)**: what luxury stays offer and typical price range
- **Tips for Neil Island (tips block)**: where to check tide times
- **FAQ: How do I reach Neil Island from Havelock?**: operators, crossing time and how far ahead to book
- **FAQ: How many days do I need on Neil Island?**: recommended number of days on Neil Island, and whether a day trip is practical
- **FAQ: When should I see the Natural Bridge?**: where to check tide times locally
- **FAQ: How do I get around Neil Island?**: availability and typical prices
- **FAQ: What is the best time to visit Neil Island?**: best months to visit Neil Island, monsoon and cyclone season
- **FAQ: Do I need a permit to visit Neil Island?**: current permit rules for Neil Island for Indian and foreign nationals
- **FAQ: Is there mobile network and an ATM in Neil Island?**: mobile networks, internet quality and ATM availability in Neil Island

#### Baratang Island (place)

- **Key facts at a glance (key_facts block) → Best time to visit**: best months, monsoon and cyclone season
- **Key facts at a glance (key_facts block) → Ideal duration**: recommended number of days
- **Key facts at a glance (key_facts block) → How to reach**: convoy rules, timings and travel time
- **Key facts at a glance (key_facts block) → Budget per day**: typical daily budget range in INR, with source and date
- **Key facts at a glance (key_facts block) → Language**: languages commonly spoken; whether English and Hindi are understood
- **Key facts at a glance (key_facts block) → Network & ATMs**: mobile networks with coverage, internet and ATM availability
- **Key facts at a glance (key_facts block) → Permits**: entry or permit rules for the limestone caves and the road through the Jarawa Tribal Reserve
- **When is the best time to visit Baratang Island? (best_time block)**: month-by-month weather, crowd levels and sea conditions for Baratang Island
- **How do I reach Baratang from Port Blair? (how_to_reach block)**: departure times, convoy rules and travel time
- **How do I reach Baratang from Port Blair? (how_to_reach block)**: boat timings, fees and walking distance
- **Tips for Baratang (tips block)**: current rules and penalties from the A&N Administration
- **Tips for Baratang (tips block)**: typical door-to-door time
- **FAQ: How do I reach Baratang from Port Blair?**: departure times, convoy rules and travel time
- **FAQ: Can I visit Baratang as a day trip?**: whether an overnight stay is needed to see Parrot Island at dusk
- **FAQ: What are the rules on the road through the Jarawa Tribal Reserve?**: current rules and penalties, with the official source
- **FAQ: What is the best time to visit Baratang Island?**: best months to visit Baratang Island, monsoon and cyclone season
- **FAQ: Do I need a permit to visit Baratang Island?**: current permit rules for Baratang Island for Indian and foreign nationals
- **FAQ: Is there mobile network and an ATM in Baratang Island?**: mobile networks, internet quality and ATM availability in Baratang Island

#### Ross Island (Netaji Subhas Chandra Bose Dweep) (place)

- **Key facts at a glance (key_facts block) → Best time to visit**: best months, monsoon and cyclone season
- **Key facts at a glance (key_facts block) → Ideal duration**: recommended number of days
- **Key facts at a glance (key_facts block) → How to reach**: departure point, timings and closed days
- **Key facts at a glance (key_facts block) → Budget per day**: typical daily budget range in INR, with source and date
- **Key facts at a glance (key_facts block) → Language**: languages commonly spoken; whether English and Hindi are understood
- **Key facts at a glance (key_facts block) → Network & ATMs**: mobile networks with coverage, internet and ATM availability
- **Key facts at a glance (key_facts block) → Permits**: permit rules for Indian and foreign nationals
- **When is the best time to visit Ross Island? (best_time block)**: month-by-month weather, crowd levels and sea conditions for Ross Island
- **How do I reach Ross Island? (how_to_reach block)**: departure jetty, timings, fares and closed days
- **Tips for Ross Island (tips block)**: whether there is a light and sound show on the island, and its timings
- **FAQ: How do I get to Ross Island?**: departure point, timings, fares and closed days
- **FAQ: How long should I spend on Ross Island?**: typical time needed on Ross Island, including boat transfers
- **FAQ: Is Ross Island suitable for older travellers?**: whether buggies or other mobility help is available
- **FAQ: What is the best time to visit Ross Island?**: best months to visit Ross Island, monsoon and cyclone season
- **FAQ: Do I need a permit to visit Ross Island?**: current permit rules for Ross Island for Indian and foreign nationals
- **FAQ: Is there mobile network and an ATM in Ross Island?**: mobile networks, internet quality and ATM availability in Ross Island

### Attractions and activities

Location: `content/seed/andaman/pois.ts`

#### Cellular Jail National Memorial (attraction, port-blair)

- **Key facts at a glance (key_facts block) → Timings**: opening hours and closed days
- **Key facts at a glance (key_facts block) → Entry fee**: entry fee for Indian and foreign visitors, with source and date
- **Key facts at a glance (key_facts block) → Time needed**: typical time to allow
- **Key facts at a glance (key_facts block) → Best time**: best time of day and season
- **Key facts at a glance (key_facts block) → How to reach**: location relative to the airport and jetty
- **Key facts at a glance (key_facts block) → Accessibility**: step-free access, paths and facilities
- **Key facts at a glance (key_facts block) → Suitable for**: suitability for children, older travellers and non-swimmers
- **Tips (tips block)**: booking method, show times and languages
- **FAQ: What are the timings of the Cellular Jail?**: opening hours and closed days of the Cellular Jail
- **FAQ: Is there an entry fee for the Cellular Jail?**: entry fee at the Cellular Jail for Indian and foreign visitors, with source and date
- **FAQ: Is the Cellular Jail light and sound show worth it?**: show times, languages and ticket booking

#### Corbyn's Cove Beach (attraction, port-blair)

- **Key facts at a glance (key_facts block) → Timings**: opening hours and closed days
- **Key facts at a glance (key_facts block) → Entry fee**: entry fee for Indian and foreign visitors, with source and date
- **Key facts at a glance (key_facts block) → Time needed**: typical time to allow
- **Key facts at a glance (key_facts block) → Best time**: best time of day and season
- **Key facts at a glance (key_facts block) → How to reach**: travel time from the town centre
- **Key facts at a glance (key_facts block) → Accessibility**: step-free access, paths and facilities
- **Key facts at a glance (key_facts block) → Suitable for**: suitability for children, older travellers and non-swimmers
- **What to expect (what_to_expect block)**: facilities on the beach: food stalls, toilets, changing rooms
- **Tips (tips block)**: whether water sports operate here, and who regulates them
- **FAQ: Can you swim at Corbyn's Cove?**: whether swimming is permitted and where
- **FAQ: What are the timings of Corbyn's Cove Beach?**: opening hours and closed days of Corbyn's Cove Beach

#### Chidiyatapu (attraction, port-blair)

- **Key facts at a glance (key_facts block) → Timings**: opening hours and closed days
- **Key facts at a glance (key_facts block) → Entry fee**: entry fee for Indian and foreign visitors, with source and date
- **Key facts at a glance (key_facts block) → Time needed**: typical time to allow
- **Key facts at a glance (key_facts block) → How to reach**: travel time and whether buses run
- **Key facts at a glance (key_facts block) → Accessibility**: step-free access, paths and facilities
- **Key facts at a glance (key_facts block) → Suitable for**: suitability for children, older travellers and non-swimmers
- **Tips (tips block)**: road conditions and lighting
- **FAQ: When is the best time to visit Chidiyatapu?**: seasonal sunset times and any closing time
- **FAQ: What are the timings of Chidiyatapu?**: opening hours and closed days of Chidiyatapu

#### Ross Island (Netaji Subhas Chandra Bose Dweep) ruins (attraction, ross-island)

- **Key facts at a glance (key_facts block) → Timings**: opening hours and closed days
- **Key facts at a glance (key_facts block) → Entry fee**: entry fee for Indian and foreign visitors, with source and date
- **Key facts at a glance (key_facts block) → Time needed**: typical time to allow
- **Key facts at a glance (key_facts block) → Best time**: best time of day and season
- **Key facts at a glance (key_facts block) → How to reach**: departure jetty, timings and closed days
- **Key facts at a glance (key_facts block) → Accessibility**: step-free access, paths and facilities
- **Key facts at a glance (key_facts block) → Suitable for**: suitability for children, older travellers and non-swimmers
- **Tips (tips block)**: whether buggies or guided tours are available
- **FAQ: What are the timings of Ross Island?**: opening hours and closed days of Ross Island
- **FAQ: Is there an entry fee for Ross Island?**: entry fee at Ross Island for Indian and foreign visitors, with source and date

#### Radhanagar Beach (attraction, havelock-island)

- **Key facts at a glance (key_facts block) → Timings**: opening hours and closed days
- **Key facts at a glance (key_facts block) → Entry fee**: entry fee for Indian and foreign visitors, with source and date
- **Key facts at a glance (key_facts block) → Time needed**: typical time to allow
- **Key facts at a glance (key_facts block) → How to reach**: travel time from the jetty
- **Key facts at a glance (key_facts block) → Accessibility**: step-free access, paths and facilities
- **Key facts at a glance (key_facts block) → Suitable for**: suitability for children, older travellers and non-swimmers
- **Tips (tips block)**: whether changing rooms, lockers and toilets are available
- **FAQ: Is it safe to swim at Radhanagar Beach?**: lifeguard hours and any seasonal restrictions
- **FAQ: What are the timings of Radhanagar Beach?**: opening hours and closed days of Radhanagar Beach
- **FAQ: Is there an entry fee for Radhanagar Beach?**: entry fee at Radhanagar Beach for Indian and foreign visitors, with source and date

#### Elephant Beach (attraction, havelock-island)

- **Key facts at a glance (key_facts block) → Timings**: opening hours and closed days
- **Key facts at a glance (key_facts block) → Entry fee**: entry fee for Indian and foreign visitors, with source and date
- **Key facts at a glance (key_facts block) → Time needed**: typical time to allow
- **Key facts at a glance (key_facts block) → Best time**: best time of day and season
- **Key facts at a glance (key_facts block) → How to reach**: boat booking rules, timings and whether the trail is open
- **Key facts at a glance (key_facts block) → Accessibility**: step-free access, paths and facilities
- **Key facts at a glance (key_facts block) → Suitable for**: suitability for children, older travellers and non-swimmers
- **Tips (tips block)**: whether boats run in rough weather and who regulates them
- **FAQ: How do I get to Elephant Beach?**: boat booking rules, prices and trail status
- **FAQ: Can non-swimmers snorkel at Elephant Beach?**: operator rules for non-swimmers
- **FAQ: What are the timings of Elephant Beach?**: opening hours and closed days of Elephant Beach

#### Kalapathar Beach (attraction, havelock-island)

- **Key facts at a glance (key_facts block) → Timings**: opening hours and closed days
- **Key facts at a glance (key_facts block) → Entry fee**: entry fee for Indian and foreign visitors, with source and date
- **Key facts at a glance (key_facts block) → Time needed**: typical time to allow
- **Key facts at a glance (key_facts block) → How to reach**: travel time from the jetty
- **Key facts at a glance (key_facts block) → Accessibility**: step-free access, paths and facilities
- **Key facts at a glance (key_facts block) → Suitable for**: suitability for children, older travellers and non-swimmers
- **Tips (tips block)**: whether swimming is permitted and safe here
- **FAQ: What are the timings of Kalapathar Beach?**: opening hours and closed days of Kalapathar Beach

#### Laxmanpur Beach (attraction, neil-island)

- **Key facts at a glance (key_facts block) → Timings**: opening hours and closed days
- **Key facts at a glance (key_facts block) → Entry fee**: entry fee for Indian and foreign visitors, with source and date
- **Key facts at a glance (key_facts block) → Time needed**: typical time to allow
- **Key facts at a glance (key_facts block) → How to reach**: travel time from the jetty
- **Key facts at a glance (key_facts block) → Accessibility**: step-free access, paths and facilities
- **Key facts at a glance (key_facts block) → Suitable for**: suitability for children, older travellers and non-swimmers
- **FAQ: How far is the Natural Bridge from Laxmanpur Beach?**: distance and walking route between Laxmanpur Beach and the Natural Bridge
- **FAQ: What are the timings of Laxmanpur Beach?**: opening hours and closed days of Laxmanpur Beach

#### Bharatpur Beach (attraction, neil-island)

- **Key facts at a glance (key_facts block) → Timings**: opening hours and closed days
- **Key facts at a glance (key_facts block) → Entry fee**: entry fee for Indian and foreign visitors, with source and date
- **Key facts at a glance (key_facts block) → Time needed**: typical time to allow
- **Key facts at a glance (key_facts block) → Best time**: best time of day and season
- **Key facts at a glance (key_facts block) → How to reach**: walking distance from the jetty
- **Key facts at a glance (key_facts block) → Accessibility**: step-free access, paths and facilities
- **Key facts at a glance (key_facts block) → Suitable for**: suitability for children, older travellers and non-swimmers
- **Tips (tips block)**: which water activities are permitted and their prices
- **FAQ: Is Bharatpur Beach good for families?**: lifeguard presence and facilities
- **FAQ: What are the timings of Bharatpur Beach?**: opening hours and closed days of Bharatpur Beach

#### Sitapur Beach (attraction, neil-island)

- **Key facts at a glance (key_facts block) → Timings**: opening hours and closed days
- **Key facts at a glance (key_facts block) → Entry fee**: entry fee for Indian and foreign visitors, with source and date
- **Key facts at a glance (key_facts block) → Time needed**: typical time to allow
- **Key facts at a glance (key_facts block) → How to reach**: travel time from the jetty
- **Key facts at a glance (key_facts block) → Accessibility**: step-free access, paths and facilities
- **Key facts at a glance (key_facts block) → Suitable for**: suitability for children, older travellers and non-swimmers
- **Tips (tips block)**: whether swimming is safe here
- **FAQ: Can you swim at Sitapur Beach?**: whether swimming is permitted and safe at Sitapur Beach
- **FAQ: What are the timings of Sitapur Beach?**: opening hours and closed days of Sitapur Beach

#### Natural Bridge, Neil Island (attraction, neil-island)

- **Key facts at a glance (key_facts block) → Timings**: opening hours and closed days
- **Key facts at a glance (key_facts block) → Entry fee**: entry fee for Indian and foreign visitors, with source and date
- **Key facts at a glance (key_facts block) → Time needed**: typical time to allow
- **Key facts at a glance (key_facts block) → How to reach**: travel time and walking distance
- **Key facts at a glance (key_facts block) → Accessibility**: step-free access, paths and facilities
- **Key facts at a glance (key_facts block) → Suitable for**: suitability for children, older travellers and non-swimmers
- **Tips (tips block)**: where to check tide times locally
- **FAQ: When is the best time to see the Natural Bridge?**: where to check tide times
- **FAQ: Is the Natural Bridge suitable for older travellers?**: accessibility details
- **FAQ: Is there an entry fee for the Natural Bridge?**: entry fee at the Natural Bridge for Indian and foreign visitors, with source and date

#### Baratang Limestone Caves (attraction, baratang-island)

- **Key facts at a glance (key_facts block) → Timings**: opening hours and closed days
- **Key facts at a glance (key_facts block) → Entry fee**: entry fee for Indian and foreign visitors, with source and date
- **Key facts at a glance (key_facts block) → Time needed**: typical time to allow
- **Key facts at a glance (key_facts block) → Best time**: best time of day and season
- **Key facts at a glance (key_facts block) → How to reach**: travel time, boat timings and walking distance
- **Key facts at a glance (key_facts block) → Accessibility**: step-free access, paths and facilities
- **Key facts at a glance (key_facts block) → Suitable for**: suitability for children, older travellers and non-swimmers
- **Tips (tips block)**: whether guides are mandatory and fees
- **FAQ: How do you get to the Baratang limestone caves?**: timings and fees
- **FAQ: Is there an entry fee for the Baratang limestone caves?**: entry fee at the Baratang limestone caves for Indian and foreign visitors, with source and date
- **FAQ: What are the timings of the Baratang limestone caves?**: opening hours and closed days of the Baratang limestone caves

#### Baratang Mud Volcano (attraction, baratang-island)

- **Key facts at a glance (key_facts block) → Timings**: opening hours and closed days
- **Key facts at a glance (key_facts block) → Entry fee**: entry fee for Indian and foreign visitors, with source and date
- **Key facts at a glance (key_facts block) → Time needed**: typical time to allow
- **Key facts at a glance (key_facts block) → Best time**: best time of day and season
- **Key facts at a glance (key_facts block) → How to reach**: distance from the jetty and transport options
- **Key facts at a glance (key_facts block) → Accessibility**: step-free access, paths and facilities
- **Key facts at a glance (key_facts block) → Suitable for**: suitability for children, older travellers and non-swimmers
- **FAQ: What are the timings of the Baratang mud volcano?**: opening hours and closed days of the Baratang mud volcano

#### Parrot Island (attraction, baratang-island)

- **Key facts at a glance (key_facts block) → Timings**: opening hours and closed days
- **Key facts at a glance (key_facts block) → Entry fee**: entry fee for Indian and foreign visitors, with source and date
- **Key facts at a glance (key_facts block) → Time needed**: typical time to allow
- **Key facts at a glance (key_facts block) → How to reach**: boat timings, fares and booking
- **Key facts at a glance (key_facts block) → Accessibility**: step-free access, paths and facilities
- **Key facts at a glance (key_facts block) → Suitable for**: suitability for children, older travellers and non-swimmers
- **Tips (tips block)**: where to stay overnight near Baratang
- **FAQ: Can I visit Parrot Island on a day trip from Port Blair?**: whether a same-day return to Port Blair is possible after dusk

#### Scuba diving in Havelock (activity, havelock-island)

- **Key facts at a glance (key_facts block) → Timings**: opening hours and closed days
- **Key facts at a glance (key_facts block) → Price**: price for Indian and foreign visitors, with source and date
- **Key facts at a glance (key_facts block) → Time needed**: typical time to allow
- **Key facts at a glance (key_facts block) → Best time**: best time of day and season
- **Key facts at a glance (key_facts block) → Accessibility**: step-free access, paths and facilities
- **Key facts at a glance (key_facts block) → Suitable for**: suitability for children, older travellers and non-swimmers
- **Tips (tips block)**: recommended no-fly interval after diving, with source
- **Tips (tips block)**: medical form and age requirements
- **FAQ: Do I need to know swimming for scuba diving in Havelock?**: dive centres' swimming requirements for introductory dives
- **FAQ: How much does scuba diving cost in Havelock?**: current price range for introductory dives and courses, with source and date
- **FAQ: How long should I wait to fly after scuba diving?**: recommended no-fly interval after diving, with source (e.g. DAN guidelines)

#### Scuba diving in Neil Island (activity, neil-island)

- **Key facts at a glance (key_facts block) → Timings**: opening hours and closed days
- **Key facts at a glance (key_facts block) → Price**: price for Indian and foreign visitors, with source and date
- **Key facts at a glance (key_facts block) → Time needed**: typical time to allow
- **Key facts at a glance (key_facts block) → Best time**: best time of day and season
- **Key facts at a glance (key_facts block) → Accessibility**: step-free access, paths and facilities
- **Key facts at a glance (key_facts block) → Suitable for**: suitability for children, older travellers and non-swimmers
- **Tips (tips block)**: recommended no-fly interval after diving, with source
- **Tips (tips block)**: medical form and age requirements
- **FAQ: How much does scuba diving cost in Neil Island?**: current price range, with source and date

#### Snorkelling in Havelock (activity, havelock-island)

- **Key facts at a glance (key_facts block) → Timings**: opening hours and closed days
- **Key facts at a glance (key_facts block) → Price**: price for Indian and foreign visitors, with source and date
- **Key facts at a glance (key_facts block) → Time needed**: typical time to allow
- **Key facts at a glance (key_facts block) → Best time**: best time of day and season
- **Key facts at a glance (key_facts block) → Accessibility**: step-free access, paths and facilities
- **Key facts at a glance (key_facts block) → Suitable for**: suitability for children, older travellers and non-swimmers
- **Tips (tips block)**: operator rules for non-swimmers
- **FAQ: Can non-swimmers snorkel in Havelock?**: operator rules for non-swimmers
- **FAQ: How much does snorkelling cost in Havelock?**: current price range, with source and date

#### Sea walking in Havelock (activity, havelock-island)

- **Key facts at a glance (key_facts block) → Timings**: opening hours and closed days
- **Key facts at a glance (key_facts block) → Price**: price for Indian and foreign visitors, with source and date
- **Key facts at a glance (key_facts block) → Time needed**: typical time to allow
- **Key facts at a glance (key_facts block) → Best time**: best time of day and season
- **Key facts at a glance (key_facts block) → How to reach**: where sea walks operate and how to book
- **Key facts at a glance (key_facts block) → Accessibility**: step-free access, paths and facilities
- **Key facts at a glance (key_facts block) → Suitable for**: suitability for children, older travellers and non-swimmers
- **Tips (tips block)**: age and health restrictions for sea walking
- **FAQ: Do I need to know swimming for sea walking?**: operators' swimming requirements for sea walking
- **FAQ: How much does sea walking cost in Havelock?**: current price range, with source and date

#### Mangrove kayaking in Havelock (activity, havelock-island)

- **Key facts at a glance (key_facts block) → Timings**: opening hours and closed days
- **Key facts at a glance (key_facts block) → Price**: price for Indian and foreign visitors, with source and date
- **Key facts at a glance (key_facts block) → Time needed**: typical time to allow
- **Key facts at a glance (key_facts block) → Best time**: best time of day and season
- **Key facts at a glance (key_facts block) → How to reach**: meeting points and booking
- **Key facts at a glance (key_facts block) → Accessibility**: step-free access, paths and facilities
- **Key facts at a glance (key_facts block) → Suitable for**: suitability for children, older travellers and non-swimmers
- **Tips (tips block)**: tide-dependent timings
- **FAQ: Is mangrove kayaking in Havelock suitable for beginners?**: operator age limits and requirements
- **FAQ: Can you see bioluminescence while kayaking in Havelock?**: which operators run night trips

#### Glass-bottom boat ride in Neil Island (activity, neil-island)

- **Key facts at a glance (key_facts block) → Timings**: opening hours and closed days
- **Key facts at a glance (key_facts block) → Price**: price for Indian and foreign visitors, with source and date
- **Key facts at a glance (key_facts block) → Time needed**: typical time to allow
- **Key facts at a glance (key_facts block) → Best time**: best time of day and season
- **Key facts at a glance (key_facts block) → Accessibility**: step-free access, paths and facilities
- **Key facts at a glance (key_facts block) → Suitable for**: suitability for children, older travellers and non-swimmers
- **Tips (tips block)**: boat licensing and safety rules
- **FAQ: How much does a glass-bottom boat ride cost in Neil Island?**: current price range, with source and date

#### Cellular Jail light and sound show (activity, port-blair)

- **Key facts at a glance (key_facts block) → Timings**: opening hours and closed days
- **Key facts at a glance (key_facts block) → Price**: price for Indian and foreign visitors, with source and date
- **Key facts at a glance (key_facts block) → Time needed**: typical time to allow
- **Key facts at a glance (key_facts block) → Accessibility**: step-free access, paths and facilities
- **Key facts at a glance (key_facts block) → Suitable for**: suitability for children, older travellers and non-swimmers
- **What to expect (what_to_expect block)**: show languages and duration
- **Tips (tips block)**: booking method, show times and languages
- **FAQ: What time is the Cellular Jail light and sound show?**: current show times and languages
- **FAQ: How do I book the Cellular Jail light and sound show?**: official booking method

### Transfer routes

Location: `content/seed/andaman/transfers.ts`

#### port-blair to havelock-island (ferry_govt)

- **notes**: government ferry: operator, crossing time, fares, departure times and booking method

#### port-blair to havelock-island (ferry_private)

- **notes**: private ferries: operators, crossing time, fares, departure times and booking method

#### havelock-island to port-blair (ferry_govt)

- **notes**: government ferry: operator, crossing time, fares, departure times and booking method

#### havelock-island to port-blair (ferry_private)

- **notes**: private ferries: operators, crossing time, fares, departure times and booking method

#### havelock-island to neil-island (ferry_govt)

- **notes**: government ferry: operator, crossing time, fares, departure times and booking method

#### havelock-island to neil-island (ferry_private)

- **notes**: private ferries: operators, crossing time, fares, departure times and booking method

#### neil-island to havelock-island (ferry_govt)

- **notes**: government ferry: operator, crossing time, fares, departure times and booking method

#### neil-island to havelock-island (ferry_private)

- **notes**: private ferries: operators, crossing time, fares, departure times and booking method

#### port-blair to neil-island (ferry_govt)

- **notes**: government ferry: operator, crossing time, fares, departure times and booking method

#### port-blair to neil-island (ferry_private)

- **notes**: private ferries: operators, crossing time, fares, departure times and booking method

#### neil-island to port-blair (ferry_govt)

- **notes**: government ferry: operator, crossing time, fares, departure times and booking method

#### neil-island to port-blair (ferry_private)

- **notes**: private ferries: operators, crossing time, fares, departure times and booking method

#### port-blair to baratang-island (road)

- **notes**: departure times, convoy rules and travel time

#### baratang-island to port-blair (road)

- **notes**: departure times, convoy rules and travel time

#### port-blair to ross-island (boat)

- **notes**: departure jetty, boat timings, fares and closed days

#### ross-island to port-blair (boat)

- **notes**: last boat back and closed days

### Guides

Location: `content/seed/andaman/guides.ts`

#### Best Time to Visit the Andaman Islands

- **Key takeaways (key_takeaways block)**: months with the calmest seas, with source
- **Key takeaways (key_takeaways block)**: monsoon months and how often ferries are cancelled
- **Month-by-month: weather, crowds and sea conditions (best_time block)**: month-by-month weather, crowd levels and sea conditions, with sources (IMD)
- **body**: best months, with source (IMD climate data)
- **body**: monsoon months and typical disruption
- **body**: best diving months and typical visibility, from dive centres
- **body**: peak months and how far ahead to book
- **FAQ: Which month is best for the Andaman Islands?**: best months to visit, with source
- **FAQ: Can I visit the Andamans in the monsoon?**: monsoon months
- **FAQ: When is the cheapest time to visit the Andamans?**: off-season months and typical price differences, with source and date

#### How to Reach the Andaman Islands

- **Key takeaways (key_takeaways block)**: ports, frequency and voyage time
- **Ways to reach the Andaman Islands (how_to_reach block)**: cities with direct flights and typical flight time
- **Ways to reach the Andaman Islands (how_to_reach block)**: ports, operator, frequency, voyage time and booking
- **body**: cities with direct flights and typical flight time
- **body**: ports, frequency, voyage time and booking method
- **body**: operators, crossing times and booking rules
- **FAQ: Is there a flight to Havelock Island?**: whether any seaplane or helicopter service currently operates
- **FAQ: How long is the ferry from Port Blair to Havelock?**: crossing time by government and private ferry, with source

#### Andaman Permits and Entry Rules

- **Key takeaways (key_takeaways block)**: permit rules for Indian citizens, with official source
- **Key takeaways (key_takeaways block)**: permit rules for foreign nationals, with official source
- **body**: current rules for Indian citizens, with official source and date
- **body**: current rules for foreign nationals, including any Restricted Area Permit, with official source and date
- **body**: list of restricted areas, with official source
- **body**: current rules and penalties, with official source
- **FAQ: Do Indians need a permit to visit the Andaman Islands?**: current rules for Indian citizens, with official source
- **FAQ: Do foreigners need a permit to visit the Andaman Islands?**: current rules for foreign nationals, with official source

#### Andaman Trip Budget: What a Trip Costs

- **Key takeaways (key_takeaways block)**: daily budget ranges in INR for budget, mid-range and luxury travel, with source and date
- **Typical costs (table block) → row**: INR range
- **body**: typical total cost for a 5-day trip per person, by budget level, with source and date
- **body**: ATM availability on Havelock and Neil
- **FAQ: How much does a 5-day Andaman trip cost?**: typical cost range per person, with source and date
- **FAQ: Is the Andaman trip expensive?**: typical ranges
- **FAQ: Do UPI and cards work in the Andamans?**: current coverage

### Itineraries

Location: `content/seed/andaman/itineraries.ts`

#### 2 Days in Port Blair: History, Ross Island and Sunset

- **Tips for this itinerary (tips block)**: Ross Island boat timings and closed days

#### 3 Days in Andaman: Port Blair and Havelock

- **Tips for this itinerary (tips block)**: ferry timings that make a day-3 return work

#### 5 Days in Andaman: Port Blair, Havelock and Neil

- **Tips for this itinerary (tips block)**: ferry timings for Havelock to Neil and Neil to Port Blair

### Authors

Location: `content/seed/andaman/authors.ts`

#### Andaman Chalo Editorial Team

- **credentials**: real editors' names, photos and credentials (e.g. local experience, dive certifications)
- **location**: where the editorial team is based

<!-- END GENERATED -->

## 3. Not in the seed yet

These are empty fields rather than placeholder text, so section 2 cannot list them.

- [ ] Official names: confirm the current official names and their spelling: Sri Vijaya Puram (Port Blair), Swaraj Dweep (Havelock), Shaheed Dweep (Neil), Netaji Subhas Chandra Bose Dweep (Ross Island).
- [ ] Coordinates (`lat`, `lng`) for every place, attraction and activity. They are left empty on purpose; maps, "nearby" links and distance-based features skip entries without coordinates.
- [ ] Map bounds and default zoom for the region and each place.
- [ ] Photos for every destination, attraction and activity, with licence and credit. Until then pages have no photos, and share images are text cards.

## 4. Facts later phases will need

- [ ] Ferry schedules and fares in a form the trip planner and booking flow can use (beyond the notes on each transfer route in section 2).
- [ ] Port Blair to Baratang by road: convoy rules and timings, if any.

## 5. Legal and trust pages (needed before launch, Phase 7)

- [ ] Privacy policy, terms, cancellation and refund policy, cookie policy: drafts will be marked `TODO-VERIFY` and need a lawyer's review (DPDP Act 2023 and Rules).
- [ ] Grievance officer name and contact details (needed in the privacy policy and terms).
- [ ] Trust badges: memberships, licences and partners, each with proof (`partners` table).
