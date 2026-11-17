/**
 * Normalizes an origin for exact comparison. Only trailing slashes are
 * removed; scheme, host, and port must match exactly.
 */
export function normalizeOrigin(value) {
  return String(value).trim().replace(/\/+$/, '');
}
