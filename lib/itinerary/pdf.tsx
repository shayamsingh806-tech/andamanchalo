import "server-only";

import { Document, Link, Page, StyleSheet, Text, View, renderToBuffer } from "@react-pdf/renderer";
import { site } from "@/lib/site";
import type { PlannerCatalog } from "./catalog";
import { formatClock, orderedItems, type ScheduledItem, type ScheduledTrip } from "./engine";
import { SLOT_LABELS, type TripInputs, type TripPlan } from "./schema";
import { dayLabel, inputsLines, itemName } from "./share";

/**
 * The printable itinerary (PDF). Rendered on the server from the same
 * engine output as the editor. Uses the PDF's built-in Helvetica, which has
 * no rupee sign or non-Latin glyphs, so text is reduced to what it can show
 * and amounts are written "Rs".
 */

const BRAND = site.themeColor;

const styles = StyleSheet.create({
  page: { paddingTop: 40, paddingBottom: 56, paddingHorizontal: 44, fontFamily: "Helvetica", fontSize: 10, color: "#1f2937", lineHeight: 1.4 },
  brand: { fontSize: 9, color: BRAND, fontFamily: "Helvetica-Bold", letterSpacing: 1, textTransform: "uppercase" },
  title: { fontSize: 20, fontFamily: "Helvetica-Bold", marginTop: 4, marginBottom: 8 },
  details: { marginBottom: 14, color: "#4b5563" },
  day: { marginBottom: 12 },
  dayHeading: { fontSize: 12, fontFamily: "Helvetica-Bold", color: BRAND, borderBottomWidth: 1, borderBottomColor: "#d1d5db", paddingBottom: 3, marginBottom: 5 },
  row: { flexDirection: "row", marginBottom: 3 },
  time: { width: 70, color: "#6b7280" },
  body: { flex: 1 },
  name: { fontFamily: "Helvetica-Bold" },
  muted: { color: "#6b7280" },
  section: { marginTop: 10, paddingTop: 8, borderTopWidth: 1, borderTopColor: "#e5e7eb" },
  sectionTitle: { fontFamily: "Helvetica-Bold", marginBottom: 4 },
  footer: { position: "absolute", bottom: 24, left: 44, right: 44, fontSize: 8, color: "#9ca3af", flexDirection: "row", justifyContent: "space-between" },
});

/** Keep to characters Helvetica (WinAnsi) can draw; rupee amounts become "Rs". */
export function pdfText(value: string): string {
  return value
    .replace(/₹\s?/g, "Rs ")
    .replace(/[‐-‒]/g, "-")
    .replace(/[^\u0009\u000a -~ -ÿ–—‘’“”•…]/g, "");
}

const inr = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });

function whenText(s: ScheduledItem | undefined): string {
  if (!s) return "";
  if (s.anchor === "sunrise") return "Sunrise";
  if (s.startMin == null) return "";
  return `${s.anchor === "sunset" ? "Sunset, " : ""}~${formatClock(s.startMin)}`;
}

function detailText(s: ScheduledItem | undefined): string | null {
  if (!s || s.missing) return s?.missing ? "No longer in our guide" : null;
  const parts: string[] = [];
  if (s.mode) {
    parts.push(s.durationVerified ? `about ${s.durationMin} min` : "crossing time not yet verified");
    if (s.bufferMin > 0) parts.push(`be there ${s.bufferMin} min early`);
  } else if (s.category) {
    parts.push(s.durationVerified ? `about ${s.durationMin} min` : `planning allowance ${s.durationMin} min`);
  }
  if (s.travelMin != null) parts.push(`${s.travelKind === "estimate" ? "about" : "allow"} ${s.travelMin} min to get there`);
  return parts.length > 0 ? parts.join(" · ") : null;
}

export interface PdfOptions {
  plan: TripPlan;
  inputs: TripInputs;
  catalog: PlannerCatalog;
  scheduled: ScheduledTrip;
  url: string | null;
}

function TripDocument({ plan, inputs, catalog, scheduled, url }: PdfOptions) {
  const cost = scheduled.cost;
  const warnings = scheduled.warnings.filter((w) => w.level !== "info").slice(0, 12);
  return (
    <Document title={pdfText(plan.title)} author={site.name} creator={site.name}>
      <Page size="A4" style={styles.page}>
        <Text style={styles.brand}>{site.name}</Text>
        <Text style={styles.title}>{pdfText(plan.title)}</Text>
        <View style={styles.details}>
          {inputsLines(inputs, catalog).map((line) => (
            <Text key={line}>{pdfText(line)}</Text>
          ))}
          {plan.summary ? <Text style={{ marginTop: 4 }}>{pdfText(plan.summary)}</Text> : null}
        </View>

        {plan.days.map((day, i) => {
          const timed = new Map(scheduled.days[i]?.items.map((s) => [s.item.id, s]) ?? []);
          const items = orderedItems(day.items);
          return (
            <View key={day.id} style={styles.day} wrap={items.length > 8}>
              <Text style={styles.dayHeading}>{dayLabel(inputs, i)}</Text>
              {items.length === 0 ? <Text style={styles.muted}>Free day</Text> : null}
              {items.map((item) => {
                const s = timed.get(item.id);
                const detail = detailText(s);
                return (
                  <View key={item.id} style={styles.row} wrap={false}>
                    <Text style={styles.time}>{whenText(s) || SLOT_LABELS[item.slot]}</Text>
                    <View style={styles.body}>
                      <Text style={styles.name}>{pdfText(itemName(item, catalog))}</Text>
                      {detail ? <Text style={styles.muted}>{detail}</Text> : null}
                      {item.notes ? <Text>{pdfText(item.notes)}</Text> : null}
                    </View>
                  </View>
                );
              })}
              {day.note ? <Text style={{ marginTop: 2 }}>{pdfText(day.note)}</Text> : null}
            </View>
          );
        })}

        <View style={styles.section} wrap={false}>
          <Text style={styles.sectionTitle}>Costs</Text>
          <Text>
            {cost.priced > 0
              ? `Verified entry fees and fares: Rs ${inr.format(cost.min)}${cost.max !== cost.min ? ` to Rs ${inr.format(cost.max)}` : ""} per person, for ${cost.priced} item${cost.priced === 1 ? "" : "s"}.`
              : "We don't have verified prices for these stops yet."}
            {cost.unpriced > 0 ? ` ${cost.unpriced} item${cost.unpriced === 1 ? "" : "s"} without a verified price.` : ""}
            {" "}Stays, meals and local transport are not included.
          </Text>
        </View>

        {warnings.length > 0 ? (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Things to check</Text>
            {warnings.map((w, i) => (
              <Text key={`${w.code}-${w.dayIndex}-${i}`}>• {pdfText(w.message)}</Text>
            ))}
          </View>
        ) : null}

        <View style={styles.section}>
          <Text style={styles.muted}>
            Times are planning estimates, not bookings. Check opening hours, permits and ferry timings with official
            sources before you travel.
          </Text>
          {url ? (
            <Link src={url} style={{ color: BRAND, marginTop: 4 }}>
              {url}
            </Link>
          ) : null}
        </View>

        <View style={styles.footer} fixed>
          <Text>{site.name}</Text>
          <Text render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
}

export function renderTripPdf(options: PdfOptions): Promise<Buffer> {
  return renderToBuffer(<TripDocument {...options} />);
}
