/**
 * Query normalisation (cache keys, logs) and PII scrubbing (logs). Pure and
 * dependency-free so both server and client code can use it.
 */

export const MAX_QUERY_LENGTH = 200;

/**
 * Canonical form of a query: Unicode-normalised, lower case, single spaces,
 * no control characters or trailing punctuation, at most 200 characters.
 * "  Best time to VISIT Havelock?? " -> "best time to visit havelock".
 */
export function normalizeQuery(raw: string): string {
  return raw
    .normalize("NFKC")
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, " ")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_QUERY_LENGTH)
    .replace(/[\s?!.,;:]+$/, "")
    .trim();
}

/**
 * Remove personal data before a query is stored in search_logs: e-mail
 * addresses, links, phone or ID numbers (7+ digits, with or without spaces
 * and dashes), and codes mixing letters with 5+ digits (passport, PNR...).
 * Budgets like "40000" or "40k" are kept: they are what the content team needs.
 */
export function scrubPii(query: string): string {
  return query
    .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, "[email]")
    .replace(/\b(?:https?:\/\/|www\.)\S+/gi, "[link]")
    // Codes first, so "ab12345678" goes whole rather than leaving "ab[phone]".
    .replace(/\b[a-z0-9]{6,}\b/gi, (token) =>
      /[a-z]/i.test(token) && (token.match(/\d/g)?.length ?? 0) >= 5 ? "[number]" : token,
    )
    .replace(/\+?\d[\d\s().-]{5,}\d/g, (m) => (m.replace(/\D/g, "").length >= 7 ? "[phone]" : m));
}
