/* ============================================================
   UMO — DOB Storage Utility
   Manages date-of-birth persistence in localStorage
   ============================================================ */

const DOB_KEY = 'umo_user_dob_v1';

/**
 * Furthest timezone ahead of UTC (UTC+14). Mirrors the server's date-of-birth
 * check so a server-confirmed value is not rejected on a device behind UTC.
 */
const MAX_DOB_UTC_OFFSET_HOURS = 14;

function latestAllowedDOBDateString(now = new Date()) {
  const latest = new Date(now.getTime() + MAX_DOB_UTC_OFFSET_HOURS * 60 * 60 * 1000);
  const year = latest.getUTCFullYear();
  const month = String(latest.getUTCMonth() + 1).padStart(2, '0');
  const day = String(latest.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Retrieve the stored DOB string from localStorage.
 * Returns null if nothing is stored or on any error.
 */
export function getDOB() {
  try {
    const raw = localStorage.getItem(DOB_KEY);
    return raw ?? null;
  } catch {
    return null;
  }
}

/**
 * Persist a DOB string to localStorage.
 * @param {string} isoDateString — YYYY-MM-DD format
 */
export function saveDOB(isoDateString) {
  try {
    localStorage.setItem(DOB_KEY, isoDateString);
    return true;
  } catch {
    return false;
  }
}

/**
 * Remove any stored DOB (e.g. via settings reset).
 */
export function clearDOB() {
  try {
    localStorage.removeItem(DOB_KEY);
    return true;
  } catch {
    return false;
  }
}

/**
 * Validate that a stored DOB string is a real, non-future calendar date.
 * Rejects malformed or corrupted values.
 * @param {string|null} stored
 * @returns {boolean}
 */
export function isValidStoredDOB(stored) {
  if (!stored || typeof stored !== 'string') return false;

  // Must match YYYY-MM-DD exactly
  const pattern = /^\d{4}-\d{2}-\d{2}$/;
  if (!pattern.test(stored)) return false;

  const date = new Date(stored + 'T00:00:00');
  if (isNaN(date.getTime())) return false;

  // Must not be in the future. The UTC+14 allowance keeps the device and the
  // server consistent around midnight and across the date line.
  if (stored > latestAllowedDOBDateString()) return false;

  // Must represent a real date (e.g. reject Feb 30)
  const [year, month, day] = stored.split('-').map(Number);
  if (
    date.getFullYear() !== year ||
    date.getMonth() + 1 !== month ||
    date.getDate() !== day
  ) {
    return false;
  }

  return true;
}

/**
 * Parse a stored DOB string into a Date object.
 * Returns null for invalid input.
 * @param {string|null} stored
 * @returns {Date|null}
 */
export function parseDOB(stored) {
  if (!isValidStoredDOB(stored)) return null;
  return new Date(stored + 'T00:00:00');
}

