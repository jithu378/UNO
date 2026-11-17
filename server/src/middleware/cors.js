import { env } from '../config/env.js';
import { normalizeOrigin } from '../utils/origins.js';
import { AppError } from './errors.js';

const ALLOWED_METHODS = 'GET, POST, PUT, PATCH, DELETE, OPTIONS';
const ALLOWED_HEADERS = 'Content-Type, X-Request-Id';

/**
 * Strict CORS for credentialed requests.
 *
 * Allowed origins are exact matches from `env.corsOrigins` (`CORS_ORIGINS` plus
 * `PUBLIC_ORIGIN`, with local Vite origins outside production). Wildcards are
 * never used because `Access-Control-Allow-Credentials` is enabled.
 */
export function createCorsMiddleware({ allowedOrigins = env.corsOrigins, maxAgeSeconds = 600 } = {}) {
  const allowed = new Set(allowedOrigins.map(normalizeOrigin));

  return function cors(req, res, next) {
    const origin = req.get('origin');
    const originAllowed = Boolean(origin) && allowed.has(normalizeOrigin(origin));

    if (origin) res.vary('Origin');

    if (originAllowed) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
    }

    if (req.method === 'OPTIONS') {
      if (origin && !originAllowed) {
        next(new AppError(403, 'ORIGIN_NOT_ALLOWED', 'The request origin is not allowed.'));
        return;
      }

      if (originAllowed) {
        res.setHeader('Access-Control-Allow-Methods', ALLOWED_METHODS);
        res.setHeader('Access-Control-Allow-Headers', ALLOWED_HEADERS);
        res.setHeader('Access-Control-Max-Age', String(maxAgeSeconds));
      }

      res.status(204).end();
      return;
    }

    next();
  };
}

export const corsMiddleware = createCorsMiddleware();
