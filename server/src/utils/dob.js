/**
 * Date-of-birth helpers.
 *
 * Date of birth is stored as an ISO date-only string (`YYYY-MM-DD`) so that no
 * timezone conversion can shift a player's birthday by a day. Calendar checks
 * are performed in UTC on the date components themselves.
 */

/** Matches an ISO date-only string. */
export const DOB_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

/** The earliest year accepted by the UMO date-of-birth screen. */
export const MIN_DOB_YEAR = 1900;

/**
 * The furthest timezone ahead of UTC (UTC+14).
 *
 * A player can legitimately be born "today" in that timezone while the server's
 * UTC date is still the previous day. Comparing against UTC+14 accepts every
 * valid local "today" without permitting a birthday that is not yet possible
 * anywhere in the world.
 */
export const MAX_DOB_UTC_OFFSET_HOURS = 14;

const HOUR_MS = 60 * 60 * 1000;

function pad2(value) {
  return String(value).padStart(2, '0');
}

/** Formats a Date's UTC calendar date as `YYYY-MM-DD`. */
export function toUtcDateString(date) {
  return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}`;
}

/**
 * Parses a date-only string into its calendar components.
 * Returns null for malformed or non-existent dates (for example `2026-02-30`).
 */
export function parseDateOnly(value) {
  if (typeof value !== 'string') return null;

  const match = DOB_PATTERN.exec(value);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1) return null;

  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year
    || date.getUTCMonth() + 1 !== month
    || date.getUTCDate() !== day
  ) {
    return null;
  }

  return { year, month, day };
}

/**
 * Validates a date of birth. The value must be a real calendar date, no earlier
 * than 1900, and not in the future.
 *
 * `now` is injectable so timezone behaviour is deterministic in tests.
 */
export function validateDateOfBirth(value, { now = new Date() } = {}) {
  const parsed = parseDateOnly(value);
  if (!parsed) {
    return {
      valid: false,
      error: 'Date of birth must be a real date in YYYY-MM-DD format.',
    };
  }

  if (parsed.year < MIN_DOB_YEAR) {
    return { valid: false, error: 'Please enter a valid year of birth.' };
  }

  const latestAllowed = toUtcDateString(
    new Date(now.getTime() + MAX_DOB_UTC_OFFSET_HOURS * HOUR_MS),
  );
  if (value > latestAllowed) {
    return { valid: false, error: 'Date of birth cannot be in the future.' };
  }

  return { valid: true, value };
}
