/**
 * Validate a date-of-birth given day, month, year integers.
 *
 * @param {number} day
 * @param {number} month  — 1-based (January = 1)
 * @param {number} year
 * @returns {{ valid: boolean, error?: string, isoDate?: string }}
 */
export function validateDOB(day, month, year) {
  if (!day || !month || !year) {
    return { valid: false, error: 'Please select your complete date of birth.' };
  }

  // Construct and verify the date
  const date = new Date(year, month - 1, day);
  if (
    isNaN(date.getTime()) ||
    date.getFullYear() !== year ||
    date.getMonth() + 1 !== month ||
    date.getDate() !== day
  ) {
    return { valid: false, error: 'That date doesn\'t exist. Please check the day, month and year.' };
  }

  // Must not be in the future
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  if (date > today) {
    return { valid: false, error: 'Your birthday can\'t be in the future.' };
  }

  // Reasonable minimum year
  if (year < 1900) {
    return { valid: false, error: 'Please enter a valid year.' };
  }

  const isoDate = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  return { valid: true, isoDate };
}

/**
 * Checks that a string is a real calendar date in `YYYY-MM-DD` form.
 * Does not enforce a future limit, so a server-provided date is not rejected
 * because of a different device timezone.
 *
 * @param {unknown} value
 * @returns {boolean}
 */
export function isDateOnlyString(value) {
  if (typeof value !== 'string') return false;

  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));

  return (
    date.getUTCFullYear() === year
    && date.getUTCMonth() + 1 === month
    && date.getUTCDate() === day
  );
}

/**
 * Returns the number of days in a given month/year.
 * @param {number} month — 1-based
 * @param {number} year
 * @returns {number}
 */
export function daysInMonth(month, year) {
  if (!month) return 31;
  return new Date(year || 2000, month, 0).getDate();
}

/** All months as label/value pairs */
export const MONTHS = [
  { value: 1,  label: 'January' },
  { value: 2,  label: 'February' },
  { value: 3,  label: 'March' },
  { value: 4,  label: 'April' },
  { value: 5,  label: 'May' },
  { value: 6,  label: 'June' },
  { value: 7,  label: 'July' },
  { value: 8,  label: 'August' },
  { value: 9,  label: 'September' },
  { value: 10, label: 'October' },
  { value: 11, label: 'November' },
  { value: 12, label: 'December' },
];

