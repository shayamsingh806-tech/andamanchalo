import "server-only";

import { after } from "next/server";

/**
 * Run non-essential work (logging, cache writes) after the response is sent.
 * Outside a request (scripts, tests) `after` throws, so the work runs now.
 * Failures are logged, never thrown: they must not break the request.
 */
export function runAfter(task: () => Promise<unknown>): void {
  const safe = () =>
    task().catch((error: unknown) => {
      console.error("background task failed:", error instanceof Error ? error.message : error);
    });
  try {
    after(safe);
  } catch {
    void safe();
  }
}
