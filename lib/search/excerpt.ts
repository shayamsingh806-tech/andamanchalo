/**
 * Pick the part of a page most relevant to a question, for the answer
 * card's sources. The opening lines (the page's direct answer and summary)
 * always go first; then the lines sharing the most words with the question,
 * kept in page order, up to maxChars.
 */

const STOP_WORDS = new Set(
  "a an and are at be best by can do does for from how i in is it me my of on or the to what when where which who why with you your".split(" "),
);

export const queryTerms = (query: string): string[] => [
  ...new Set(
    query
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length > 1 && !STOP_WORDS.has(w)),
  ),
];

/** Crude stem so "beaches" matches "beach" and "snorkelling" matches "snorkel". */
const stem = (word: string) => word.replace(/(ing|ings|es|s|ed|ly)$/, "").replace(/(.)\1$/, "$1");

export function excerpt(text: string, query: string, maxChars = 1800, leadLines = 2): string {
  const lines = text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.join("\n").length <= maxChars) return lines.join("\n");

  const terms = queryTerms(query).map(stem);
  const score = (line: string) => {
    const words = new Set(queryTerms(line).map(stem));
    return terms.reduce((n, t) => n + (words.has(t) ? 1 : 0), 0);
  };

  const chosen = new Set<number>();
  let used = 0;
  const take = (i: number) => {
    const line = lines[i]!;
    const cost = line.length + 1;
    if (chosen.has(i) || used + cost > maxChars) return false;
    chosen.add(i);
    used += cost;
    return true;
  };

  for (let i = 0; i < Math.min(leadLines, lines.length); i++) take(i);
  const ranked = lines
    .map((line, i) => ({ i, s: score(line) }))
    .filter(({ i, s }) => s > 0 && !chosen.has(i))
    .sort((a, b) => b.s - a.s || a.i - b.i);
  for (const { i } of ranked) take(i);
  // Fill what's left with the page's next lines.
  for (let i = 0; i < lines.length && used < maxChars; i++) take(i);

  const kept = [...chosen].sort((a, b) => a - b).map((i) => lines[i]!);
  if (kept.length > 0) return kept.join("\n");
  // A single line longer than the budget: cut it at a word boundary.
  return `${lines[0]!.slice(0, maxChars).replace(/\s+\S*$/, "")}…`;
}
