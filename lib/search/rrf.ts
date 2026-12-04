/**
 * Reciprocal Rank Fusion (Cormack, Clarke & Büttcher, 2009).
 *
 * Each retrieval method (full-text, fuzzy title, vector) ranks documents on
 * its own scale; those scores can't be compared. RRF uses only the ranks:
 *
 *   score(d) = Σ over lists that contain d of  1 / (k + rank(d))
 *
 * k = 60 (the paper's value) damps the head of each list so one method alone
 * can't dominate, and a page found by several methods beats a page that only
 * one method put first.
 */

export const RRF_K = 60;

/** RRF score from 1-based ranks; null/undefined (not in that list) adds nothing. */
export function rrfScore(ranks: ReadonlyArray<number | null | undefined>, k = RRF_K): number {
  let score = 0;
  for (const rank of ranks) {
    if (rank != null && rank >= 1) score += 1 / (k + rank);
  }
  return score;
}

/**
 * Fuse ranked lists of ids. Returns every id with its score, best first;
 * equal scores keep the order in which ids were first seen (first list first).
 */
export function reciprocalRankFusion(lists: ReadonlyArray<readonly string[]>, k = RRF_K): Array<{ id: string; score: number }> {
  const scores = new Map<string, number>();
  for (const list of lists) {
    const seen = new Set<string>();
    list.forEach((id, index) => {
      if (seen.has(id)) return; // a list counts each id once, at its best rank
      seen.add(id);
      scores.set(id, (scores.get(id) ?? 0) + 1 / (k + index + 1));
    });
  }
  return [...scores].map(([id, score]) => ({ id, score })).sort((a, b) => b.score - a.score);
}

export interface RankedCandidate {
  keywordRank: number | null;
  fuzzyRank: number | null;
  vectorRank: number | null;
  title: string;
}

/**
 * Order candidates from search_candidates() by RRF over their three ranks.
 * Ties go to the better keyword rank, then the title, so results are stable.
 */
export function fuseCandidates<T extends RankedCandidate>(rows: readonly T[], k = RRF_K): Array<T & { score: number }> {
  return rows
    .map((row) => ({ ...row, score: rrfScore([row.keywordRank, row.fuzzyRank, row.vectorRank], k) }))
    .filter((row) => row.score > 0)
    .sort(
      (a, b) =>
        b.score - a.score ||
        (a.keywordRank ?? Infinity) - (b.keywordRank ?? Infinity) ||
        a.title.localeCompare(b.title),
    );
}
