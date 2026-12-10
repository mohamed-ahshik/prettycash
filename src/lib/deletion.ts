const MS_PER_DAY = 86_400_000;

/**
 * Formats a purge deadline for display, e.g. "January 9, 2027".
 *
 * Returns the input unchanged when it is not a parseable date so a screen can
 * still show something meaningful instead of "Invalid Date".
 */
export function formatPurgeDate(iso: string, locale = 'en-US'): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;

  return date.toLocaleDateString(locale, {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

/**
 * Whole days remaining until the purge instant, clamped at zero.
 *
 * Part of a day counts as a day remaining, so a deadline 30 days and one hour
 * away reports 31.
 */
export function daysUntilPurge(purgeAfter: string, now: Date = new Date()): number {
  const purgeTime = Date.parse(purgeAfter);
  const nowTime = now.getTime();
  if (Number.isNaN(purgeTime) || Number.isNaN(nowTime)) return 0;

  return Math.max(0, Math.ceil((purgeTime - nowTime) / MS_PER_DAY));
}

/**
 * True once the purge instant has been reached, matching the server-side
 * `purge_after <= now()` predicate.
 *
 * An unparseable deadline is never overdue; the server decides when the row
 * actually becomes eligible.
 */
export function isPurgeOverdue(purgeAfter: string, now: Date = new Date()): boolean {
  const purgeTime = Date.parse(purgeAfter);
  if (Number.isNaN(purgeTime)) return false;

  return purgeTime <= now.getTime();
}
