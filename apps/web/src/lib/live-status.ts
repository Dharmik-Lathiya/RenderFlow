/**
 * Shared cadence for read-only queries whose rows change in a worker after the
 * browser's original request returned.
 *
 * A single fixed interval is either too slow to show a worker transition or
 * wasteful for a job that is hours away. These two speeds cover both cases,
 * and `false` stops the query entirely once nothing can change.
 */
export const LIVE_ACTIVE_POLL_MS = 5_000;
export const LIVE_IDLE_POLL_MS = 30_000;

/**
 * Analytics snapshots are rewritten by a worker on a six-hour cadence. A
 * five-minute read refresh gives a bounded staleness window without asking for
 * the same rows thousands of times between writes.
 */
export const ANALYTICS_POLL_MS = 300_000;

/**
 * The dashboard's upcoming-post and notification lists are open-ended: workers
 * append to them and a user can schedule another post from a different screen.
 * A short fixed cadence keeps both widgets useful without making them the
 * reason the page polls.
 */
export const DASHBOARD_POLL_MS = 30_000;

/**
 * @param rows current query data; `undefined` means no request has succeeded
 * @param terminal statuses that cannot change again
 * @param active statuses a worker is handling right now
 */
export function pollWhileChanging(
  rows: readonly { status: string }[] | undefined,
  terminal: ReadonlySet<string>,
  active: ReadonlySet<string>,
): number | false {
  if (rows === undefined || rows.length === 0) {
    return false;
  }
  if (rows.every((row) => terminal.has(row.status))) {
    return false;
  }
  return rows.some((row) => active.has(row.status)) ? LIVE_ACTIVE_POLL_MS : LIVE_IDLE_POLL_MS;
}
