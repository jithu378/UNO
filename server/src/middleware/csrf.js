import { env } from '../config/env.js';
import { normalizeOrigin } from '../utils/origins.js';
import { AppError } from './errors.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const BODY_METHODS = new Set(['POST', 'PUT', 'PATCH']);
const JSON_CONTENT_TYPE_PATTERN = /^application\/json(?:\s*;|$)/i;

function hasRequestBody(req) {
  const contentLength = req.get('content-length');
  if (contentLength !== undefined) {
    const parsed = Number(contentLength);
    return Number.isFinite(parsed) && parsed > 0;
  }
  return req.get('transfer-encoding') !== undefined;
}

/**
 * CSRF defense for cookie-authenticated, state-changing requests.
 *
 * Browsers always send `Origin` on cross-origin (and same-origin) unsafe
 * requests. The header must match an allowed origin exactly. In production a
 * missing `Origin` is rejected as well, so only same-origin browser code and
 * explicitly configured clients can mutate state.
 *
 * The design intentionally avoids double-submit tokens: it stays valid if the
 * API is served same-origin or behind a same-origin rewrite proxy. If a future
 * deployment needs true cross-site cookies (`SameSite=None`), add a CSRF token
 * then.
 */
export function createRequireSameOrigin({
  allowedOrigins = env.corsOrigins,
  isProduction = env.isProduction,
} = {}) {
  const allowed = new Set(allowedOrigins.map(normalizeOrigin));

  return function requireSameOrigin(req, _res, next) {
    if (SAFE_METHODS.has(req.method)) {
      next();
      return;
    }

    const origin = req.get('origin');
    if (origin) {
      if (!allowed.has(normalizeOrigin(origin))) {
        next(new AppError(403, 'ORIGIN_NOT_ALLOWED', 'The request origin is not allowed.'));
        return;
      }
    } else if (isProduction) {
      next(new AppError(403, 'ORIGIN_NOT_ALLOWED', 'The request origin is required.'));
      return;
    }

    // Cross-site HTML forms cannot send `application/json`, so requiring it for
    // JSON bodies blocks the classic "simple request" CSRF vector.
    if (BODY_METHODS.has(req.method) && hasRequestBody(req)) {
      const contentType = req.get('content-type');
      if (!contentType || !JSON_CONTENT_TYPE_PATTERN.test(contentType)) {
        next(new AppError(415, 'UNSUPPORTED_MEDIA_TYPE', 'State-changing requests must use application/json.'));
        return;
      }
    }

    next();
  };
}

export const requireSameOrigin = createRequireSameOrigin();
