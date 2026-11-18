import net from 'node:net';
import crypto from 'node:crypto';
import { env } from '../config/env.js';
import { AppError } from './errors.js';

/**
 * Header that authenticates requests forwarded by the Vercel external proxy.
 * Vercel sets it through a `vercel.json` `routes` transform; it is compared
 * against `UMO_PROXY_SECRET` with a timing-safe comparison.
 */
export const PROXY_SECRET_HEADER = 'x-umo-proxy-secret';

/**
 * Forwarded-IP headers the server may trust, in preference order. Vercel sets
 * `x-vercel-forwarded-for` and `x-real-ip` to the visitor's public IP and
 * overwrites `x-forwarded-for` entirely, so client-supplied entries in these
 * headers cannot reach this service through the proxy. An explicit allowlist
 * keeps `CLIENT_IP_HEADER` (and header iteration) restricted to names that are
 * set by the trusted proxy infrastructure.
 */
const FORWARDED_IP_HEADERS = Object.freeze([
  'x-vercel-forwarded-for',
  'x-forwarded-for',
  'x-real-ip',
]);

/**
 * Paths that must stay reachable without the proxy secret so Render health
 * checks can probe the service directly.
 */
const HEALTH_PATHS = new Set(['/health', '/api/v1/health']);

/**
 * Shared rate-limit bucket key for requests whose client IP cannot be
 * determined at all (no socket address and no trusted forwarded header).
 * Deliberately a constant, never a request-controlled value.
 */
const UNTRUSTED_FALLBACK_IP = 'unknown';

const IPV4_MAPPED_PREFIX = '::ffff:';

/**
 * Express `req.ip`/`req.ips` are unsuitable for rate-limit identity: their
 * hop-count interpretation of `trust proxy` depends on how many proxies sit
 * between the client and Node, so extra `X-Forwarded-For` hops can shift which
 * entry is treated as the client. This middleware resolves the client IP
 * instead, and the rate limiters must key on `req.clientIp`.
 *
 * Behaviour:
 * - `CLIENT_IP_SOURCE=socket` (default, local development): always use the
 *   TCP socket address and ignore forwarded headers entirely.
 * - `CLIENT_IP_SOURCE=forwarded`: forwarded headers are trusted only when the
 *   `x-umo-proxy-secret` header validates against `UMO_PROXY_SECRET`. Any
 *   other request falls back to the socket address.
 * - `PROXY_ENFORCE=true`: requests without a valid secret are rejected with
 *   403, except the health-check paths, which remain directly reachable.
 *
 * Nothing here is logged: neither the secret nor raw IP addresses.
 */
export function createClientIpResolver({
  clientIpSource = env.clientIpSource,
  clientIpHeader = env.clientIpHeader,
  proxySecret = env.proxySecret,
  proxyEnforce = env.proxyEnforce,
} = {}) {
  // Forwarded headers are only consulted when a secret is configured; without
  // one there is nothing to authenticate the request against.
  const canTrustForwarded = clientIpSource === 'forwarded' && Boolean(proxySecret);

  return function clientIpResolver(req, _res, next) {
    const socketIp = normalizeIp(req.socket?.remoteAddress);

    if (!canTrustForwarded) {
      req.clientIp = socketIp ?? UNTRUSTED_FALLBACK_IP;
      req.clientIpTrusted = false;
      next();
      return;
    }

    const secretValid = isValidProxySecret(headerValue(req, PROXY_SECRET_HEADER), proxySecret);

    if (secretValid) {
      const forwardedIp = readForwardedClientIp(req, clientIpHeader);
      if (forwardedIp) {
        req.clientIp = forwardedIp;
        req.clientIpTrusted = true;
      } else {
        // The request is authenticated but carries no usable forwarded IP;
        // fall back to the socket address (Render's edge connection).
        req.clientIp = socketIp ?? UNTRUSTED_FALLBACK_IP;
        req.clientIpTrusted = false;
      }
    } else {
      // Untrusted: the socket address is the only identity that cannot be
      // forged through headers.
      req.clientIp = socketIp ?? UNTRUSTED_FALLBACK_IP;
      req.clientIpTrusted = false;
    }

    if (proxyEnforce && !secretValid && !HEALTH_PATHS.has(req.path)) {
      next(new AppError(
        403,
        'UNTRUSTED_PROXY_REQUEST',
        'The request was not forwarded by the trusted proxy.',
      ));
      return;
    }

    next();
  };
}

export const clientIpResolver = createClientIpResolver();

/** Reads a single-valued request header, or null when absent or malformed. */
function headerValue(req, name) {
  const raw = req.headers?.[name];
  if (Array.isArray(raw)) return null; // Node joins duplicates; arrays are malformed here.
  if (typeof raw !== 'string') return null;
  return raw;
}

/**
 * Timing-safe secret comparison. Length differences are rejected first
 * (timingSafeEqual requires equal lengths); both buffers are compared in full
 * so no value-dependent early exit exists beyond that.
 */
function isValidProxySecret(raw, expectedSecret) {
  if (typeof raw !== 'string' || typeof expectedSecret !== 'string') return false;
  if (!raw || !expectedSecret) return false;
  // Node joins repeated header instances with ", ". A comma therefore means a
  // duplicated or client-forged list, which is rejected outright.
  if (raw.includes(',')) return false;
  const provided = Buffer.from(raw, 'utf8');
  const expected = Buffer.from(expectedSecret, 'utf8');
  if (provided.length !== expected.length) return false;
  return crypto.timingSafeEqual(provided, expected);
}

/**
 * Validates and normalizes a single IP token.
 *
 * - Rejects anything that is not a valid IPv4 or IPv6 address (`net.isIP`).
 * - Normalizes IPv4-mapped IPv6 addresses (`::ffff:192.0.2.7`) to plain IPv4,
 *   matching how Node reports socket addresses.
 * - Returns null for invalid input rather than throwing.
 */
function normalizeIp(raw) {
  if (typeof raw !== 'string') return null;
  const candidate = raw.trim();
  if (!candidate || net.isIP(candidate) === 0) return null;
  if (candidate.startsWith(IPV4_MAPPED_PREFIX)) {
    const mapped = candidate.slice(IPV4_MAPPED_PREFIX.length);
    if (net.isIP(mapped) === 4) return mapped;
  }
  return candidate;
}

/**
 * Reads the trusted forwarded-IP header. `preferredHeader` is tried first
 * (defaults to `x-vercel-forwarded-for`), then the remaining allowlisted
 * headers in preference order. Only the leftmost address of a comma-separated
 * list is used, mirroring standard `X-Forwarded-For` client semantics.
 */
function readForwardedClientIp(req, preferredHeader) {
  const headers = req.headers ?? {};
  const orderedNames = preferredHeader === FORWARDED_IP_HEADERS[0]
    ? FORWARDED_IP_HEADERS
    : [preferredHeader, ...FORWARDED_IP_HEADERS.filter((name) => name !== preferredHeader)];

  for (const name of orderedNames) {
    const raw = headers[name];
    if (Array.isArray(raw) || typeof raw !== 'string') continue;
    if (!raw.trim()) continue;

    const leftmost = raw.split(',')[0];
    const ip = normalizeIp(leftmost);
    if (ip) return ip;
  }

  return null;
}
