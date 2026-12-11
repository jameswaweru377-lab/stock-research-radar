/** The holdings sheet is refreshed hourly by a separate job. When that job stops
 * (for example, its Google Finance sign-in lapses), the sheet keeps its last rows and
 * nothing on the page said so. This flags a sync older than three hours. */
export const STALE_SYNC_HOURS = 3;

export function syncFreshness(retrievedAt: unknown, now: Date) {
  const at = typeof retrievedAt === "string" ? Date.parse(retrievedAt) : NaN;
  if (!Number.isFinite(at)) return { stale: true, hours: null, message: "The holdings sheet has no sync time, so shares and transactions may be out of date." };
  const hours = Math.max(0, Math.floor((now.valueOf() - at) / 3600000));
  if (hours < STALE_SYNC_HOURS) return { stale: false, hours, message: null };
  const age = hours < 48 ? `${hours} hours` : `${Math.floor(hours / 24)} days`;
  return { stale: true, hours, message: `The holdings sheet last synced ${age} ago. The hourly sync has stopped, so new buys or sales will not show until it runs again. Prices on this page are still live.` };
}
