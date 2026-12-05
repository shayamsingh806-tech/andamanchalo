"use client";

import { useEffect, useState } from "react";
import { useSessionUserId } from "@/lib/auth/use-session-user";
import { myHelpfulVotes } from "@/lib/reviews/actions";
import type { ReviewView } from "@/lib/reviews/types";
import { ReviewCard } from "./review-card";

/**
 * A fixed list of published reviews from different pages (the /reviews hub,
 * a traveller's profile), each labelled with what it reviews. The reviews
 * are in the server HTML; helpful votes load in the browser.
 */
export function ReviewFeed({ items }: { items: { review: ReviewView; target: { name: string; url: string } | null }[] }) {
  const userId = useSessionUserId();
  const [votes, setVotes] = useState<Set<string>>(new Set());
  const [counts, setCounts] = useState<Record<string, number>>({});

  useEffect(() => {
    if (!userId || !items.length) return;
    let active = true;
    myHelpfulVotes(items.map((i) => i.review.id)).then((ids) => {
      if (active) setVotes(new Set(ids));
    });
    return () => {
      active = false;
    };
  }, [userId, items]);

  return (
    <ul className="space-y-4">
      {items.map(({ review, target }) => (
        <li key={review.id}>
          <ReviewCard
            review={counts[review.id] == null ? review : { ...review, helpfulCount: counts[review.id]! }}
            voted={votes.has(review.id)}
            signedInUserId={userId}
            showTarget={target}
            onVoted={(voted, count) => {
              setVotes((v) => {
                const next = new Set(v);
                if (voted) next.add(review.id);
                else next.delete(review.id);
                return next;
              });
              setCounts((c) => ({ ...c, [review.id]: count }));
            }}
          />
        </li>
      ))}
    </ul>
  );
}
