import Link from "next/link";
import { MessageSquarePlus, Star } from "lucide-react";
import type { RatingSummary } from "@/lib/data/pages";
import { monthLong } from "@/lib/format";
import { routes } from "@/lib/routes";
import { Section } from "./section";

/**
 * Traveller reviews block (spec §4 block 10). Every number comes from our own
 * moderated reviews (rating_aggregates). With no reviews yet it says so,
 * rather than showing a placeholder rating.
 */
export function ReviewsSummary({ summary, name }: { summary: RatingSummary | null; name: string }) {
  return (
    <Section title={`What do travellers say about ${name}?`} id="reviews">
      {summary && summary.average != null ? (
        <div className="grid gap-6 rounded-2xl border p-5 sm:grid-cols-[auto_1fr] sm:p-6">
          <div className="text-center sm:pr-6">
            <p className="font-heading text-5xl font-bold text-ink">{summary.average.toFixed(1)}</p>
            <p className="mt-1 flex justify-center gap-0.5" aria-label={`${summary.average.toFixed(1)} out of 5`}>
              {[1, 2, 3, 4, 5].map((n) => (
                <Star
                  key={n}
                  className={n <= Math.round(summary.average!) ? "size-4 fill-coral text-coral" : "size-4 text-border"}
                  aria-hidden
                />
              ))}
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              {summary.count} {summary.count === 1 ? "review" : "reviews"}
              {summary.verifiedCount > 0 && `, ${summary.verifiedCount} verified`}
            </p>
          </div>
          <div>
            <h3 className="sr-only">Rating breakdown</h3>
            <ul className="space-y-1.5">
              {[5, 4, 3, 2, 1].map((stars) => {
                const n = summary.distribution[stars - 1]!;
                const pct = summary.count ? Math.round((n / summary.count) * 100) : 0;
                return (
                  <li key={stars} className="flex items-center gap-2 text-sm">
                    <span className="w-12 shrink-0">{stars} star</span>
                    <span className="h-2 flex-1 overflow-hidden rounded-full bg-muted" aria-hidden>
                      <span className="block h-full rounded-full bg-coral" style={{ width: `${pct}%` }} />
                    </span>
                    <span className="w-10 shrink-0 text-right text-muted-foreground">{n}</span>
                  </li>
                );
              })}
            </ul>
            {summary.bestMonth && summary.bestMonthReviews ? (
              <p className="mt-4 text-sm">
                Travellers who visited in <strong>{monthLong(summary.bestMonth)}</strong> left the most 4- and 5-star
                reviews ({summary.bestMonthReviews}).
              </p>
            ) : null}
          </div>
        </div>
      ) : (
        <div className="flex flex-col items-start gap-3 rounded-2xl border border-dashed p-5 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-muted-foreground">No traveller reviews yet. Been to {name}? Your review helps other travellers.</p>
          <Link
            href={routes.reviews}
            className="inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-semibold text-lagoon-700 hover:bg-lagoon-50"
          >
            <MessageSquarePlus className="size-4" aria-hidden /> Write a review
          </Link>
        </div>
      )}
    </Section>
  );
}
