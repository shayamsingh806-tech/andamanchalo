import { canCreateAccounts, sweepTestAccounts } from "./support/accounts";

/** Safety net: deletes any of this run's accounts a failed test left behind. */
export default async function globalTeardown() {
  const runId = process.env.E2E_RUN_ID;
  if (!canCreateAccounts || !runId) return;
  const removed = await sweepTestAccounts({ runId });
  if (removed) console.log(`Removed ${removed} test account(s) a failed test left behind.`);
}
