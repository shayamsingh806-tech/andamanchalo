import { canCreateAccounts, sweepTestAccounts } from "./support/accounts";

/**
 * Tags this run's throwaway accounts, and removes any left by an earlier run
 * that was killed before its own cleanup (older than an hour, so a run going
 * on at the same time in another terminal isn't touched).
 */
export default async function globalSetup() {
  process.env.E2E_RUN_ID = `run-${Date.now().toString(36)}`;
  if (!canCreateAccounts) return;
  const removed = await sweepTestAccounts({ olderThanMinutes: 60 });
  if (removed) console.log(`Removed ${removed} test account(s) left over from an earlier run.`);
}
