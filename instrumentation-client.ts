import { config } from "zod/v4/core";

/*
 * Runs in the browser before the app starts (Next.js instrumentation-client).
 *
 * The first time an object schema runs, zod 4 checks whether it may compile
 * faster validators with `Function()` (eval). Our Content-Security-Policy
 * has no 'unsafe-eval' (lib/security-headers.ts), so the check is blocked
 * and Chrome records a CSP issue on every page, which also costs points in
 * Lighthouse's Best Practices. `jitless` skips the check and uses zod's
 * normal validators, which it would fall back to anyway.
 */
config({ jitless: true });
