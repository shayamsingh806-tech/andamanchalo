"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { useSessionUserId } from "@/lib/auth/use-session-user";
import { myHelpfulVotes } from "@/lib/reviews/actions";
import {
  DEFAULT_REVIEW_QUERY,
  REVIEW_SORT_LABELS,
  REVIEW_SORTS,
  reviewQueryParams,
  TRAVELLER_TYPE_LABELS,
  TRAVELLER_TYPES,
  type ReviewQuery,
  type ReviewTarget,
} from "@/lib/reviews/schema";
import type { ReviewView } from "@/lib/reviews/types";
import { ReviewCard } from "./review-card";

export interface ReviewListPage {
  reviews: ReviewView[];
  total: number;
  page: number;
  pageCount: number;
}

/**
 * Sortable, filterable list of published reviews. The first page arrives
 * in the server-rendered HTML; changing the sort, a filter or the page
 * fetches from /api/reviews (cached per query on the server).
 */
export function ReviewList({ target, initial, totalAll }: { target: ReviewTarget; initial: ReviewListPage; totalAll: number }) {
  const userId = useSessionUserId();
  const [query, setQuery] = useState<ReviewQuery>(DEFAULT_REVIEW_QUERY);
  const [page, setPage] = useState<ReviewListPage>(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [votes, setVotes] = useState<Set<string>>(new Set());
  const listTop = useRef<HTMLDivElement>(null);

  // Which of the shown reviews this visitor already marked helpful.
  useEffect(() => {
    if (!userId || !page.reviews.length) return;
    let active = true;
    myHelpfulVotes(page.reviews.map((r) => r.id)).then((ids) => {
      if (active) setVotes((v) => new Set([...v, ...ids]));
    });
    return () => {
      active = false;
    };
  }, [userId, page.reviews]);

  const load = (next: ReviewQuery, scroll = false) => {
    setQuery(next);
    start(async () => {
      try {
        const res = await fetch(`/api/reviews?${reviewQueryParams(target, next)}`);
        if (!res.ok) throw new Error(String(res.status));
        setPage((await res.json()) as ReviewListPage);
        setError(null);
        if (scroll) listTop.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      } catch {
        setError("Reviews couldn't be loaded. Please try again.");
      }
    });
  };

  const updateReview = (id: string, voted: boolean, count: number) => {
    setVotes((v) => {
      const next = new Set(v);
      if (voted) next.add(id);
      else next.delete(id);
      return next;
    });
    setPage((p) => ({ ...p, reviews: p.reviews.map((r) => (r.id === id ? { ...r, helpfulCount: count } : r)) }));
  };

  if (totalAll === 0) return null;

  return (
    <div ref={listTop} className="scroll-mt-24 space-y-4">
      <div className="flex flex-wrap items-end gap-3" role="group" aria-label="Sort and filter reviews">
        <label className="text-sm">
          <span className="block font-medium">Sort by</span>
          <select
            className="mt-1 h-9 rounded-lg border bg-white px-2 text-sm"
            value={query.sort}
            onChange={(e) => load({ ...query, sort: e.target.value as ReviewQuery["sort"], page: 1 })}
          >
            {REVIEW_SORTS.map((s) => (
              <option key={s} value={s}>
                {REVIEW_SORT_LABELS[s]}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          <span className="block font-medium">Travelled as</span>
          <select
            className="mt-1 h-9 rounded-lg border bg-white px-2 text-sm"
            value={query.travellerType ?? ""}
            onChange={(e) =>
              load({ ...query, travellerType: (e.target.value || null) as ReviewQuery["travellerType"], page: 1 })
            }
          >
            <option value="">Everyone</option>
            {TRAVELLER_TYPES.map((t) => (
              <option key={t} value={t}>
                {TRAVELLER_TYPE_LABELS[t]}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          <span className="block font-medium">Rating</span>
          <select
            className="mt-1 h-9 rounded-lg border bg-white px-2 text-sm"
            value={query.rating ?? ""}
            onChange={(e) => load({ ...query, rating: e.target.value ? Number(e.target.value) : null, page: 1 })}
          >
            <option value="">All ratings</option>
            {[5, 4, 3, 2, 1].map((n) => (
              <option key={n} value={n}>
                {n} star{n === 1 ? "" : "s"}
              </option>
            ))}
          </select>
        </label>
        <p className="ml-auto text-sm text-muted-foreground" aria-live="polite">
          {pending ? "Loading…" : `${page.total} ${page.total === 1 ? "review" : "reviews"}`}
        </p>
      </div>

      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}

      {page.reviews.length ? (
        <div className={pending ? "space-y-4 opacity-60" : "space-y-4"}>
          {page.reviews.map((r) => (
            <ReviewCard
              key={r.id}
              review={r}
              voted={votes.has(r.id)}
              signedInUserId={userId}
              onVoted={(v, c) => updateReview(r.id, v, c)}
            />
          ))}
        </div>
      ) : (
        <p className="rounded-xl border border-dashed p-4 text-sm text-muted-foreground">No reviews match these filters.</p>
      )}

      {page.pageCount > 1 ? (
        <nav className="flex items-center justify-between gap-2" aria-label="Review pages">
          <Button variant="outline" disabled={pending || page.page <= 1} onClick={() => load({ ...query, page: page.page - 1 }, true)}>
            Previous
          </Button>
          <span className="text-sm text-muted-foreground">
            Page {page.page} of {page.pageCount}
          </span>
          <Button
            variant="outline"
            disabled={pending || page.page >= page.pageCount}
            onClick={() => load({ ...query, page: page.page + 1 }, true)}
          >
            Next
          </Button>
        </nav>
      ) : null}
    </div>
  );
}
