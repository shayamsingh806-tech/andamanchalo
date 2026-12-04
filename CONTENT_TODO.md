# Content to verify (`TODO-VERIFY`)

Andaman Chalo never invents facts. Wherever the site needs a real-world fact
(prices, timings, ferry schedules, entry fees, permits, distances, phone
numbers, registrations), the code or seed holds a `TODO-VERIFY:` placeholder
instead, and the item is listed here.

- In **development**, placeholders show as a dashed amber "TODO-VERIFY" chip.
- In **production**, placeholders are hidden, so an unverified value never reaches visitors.
- When you fill one in, replace the placeholder at the location given, note the
  source and the date you checked it, and tick the box.

`tests/unit/content-todo.test.ts` fails if a `business.*` placeholder in
`lib/site.ts` is missing from this list.

## 1. Business details (needed before launch)

Location: `lib/site.ts` → `business`. Shown in the footer, contact page, legal
pages and structured data.

- [ ] `business.legalName`: registered business name
- [ ] `business.address`: registered office address
- [ ] `business.phone`: customer support phone number
- [ ] `business.email`: customer support email
- [ ] `business.supportHours`: support hours (IST)
- [ ] `business.gstin`: GSTIN
- [ ] `business.tourismRegistration`: Andaman & Nicobar tourism department registration number (confirm whether one applies)
- [ ] `NEXT_PUBLIC_WHATSAPP_NUMBER` (environment variable): WhatsApp business number. The WhatsApp button stays hidden until it is set.

## 2. Destinations (needed in Phase 2)

Location: `content/seed/andaman/destinations.ts`.

- [ ] Official names: confirm the current official names and their spelling: Sri Vijaya Puram (Port Blair), Swaraj Dweep (Havelock), Shaheed Dweep (Neil), Netaji Subhas Chandra Bose Dweep (Ross Island).
- [ ] Coordinates (`lat`, `lng`) for Port Blair, Havelock Island, Neil Island, Baratang Island and Ross Island. They are left empty on purpose; maps and distance-based features skip places without coordinates.
- [ ] Map bounds and default zoom for the region and each place.
- [ ] Destination descriptions. All places are seeded as **drafts** and stay unpublished until an editor writes and approves the text.

## 3. Guides linked from the menu (needed in Phase 2)

Location: `lib/site.ts` → `mainNav` ("Plan your visit"). These links 404 until the guides are written and published.

- [ ] `/guides/best-time-to-visit-andaman`: seasons, monsoon months, sea conditions
- [ ] `/guides/how-to-reach-andaman`: flights, ships, airports and ports
- [ ] `/guides/andaman-permits`: permit rules (Indian and foreign nationals, restricted areas, tribal reserve rules)
- [ ] `/guides/andaman-trip-budget`: typical costs (every figure needs a source and date)

## 4. Facts that later phases will need

Not in the code yet; listed so they're collected early.

- [ ] Ferry routes between Port Blair, Havelock and Neil: operators, durations, booking rules and schedules (`transfer_routes`, Phase 2/4)
- [ ] Port Blair to Baratang by road: convoy rules and timings, if any (Phase 2/4)
- [ ] Entry fees, opening days and hours for each attraction (Phase 2)
- [ ] Activity prices, durations, age and health restrictions (scuba, sea walk, snorkelling) (Phase 2)
- [ ] Cellular Jail light and sound show timings and languages (Phase 2)

## 5. Legal and trust pages (needed before launch, Phase 7)

- [ ] Privacy policy, terms, cancellation and refund policy, cookie policy: drafts will be marked `TODO-VERIFY` and need a lawyer's review (DPDP Act 2023 and Rules).
- [ ] Grievance officer name and contact details (needed in the privacy policy and terms).
- [ ] Trust badges: memberships, licences and partners, each with proof (`partners` table).
