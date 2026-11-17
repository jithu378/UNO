import { AppError } from './errors.js';

export const DEFAULT_RATE_LIMIT_WINDOW_MS = 60_000;
const DEFAULT_MAX_ENTRIES = 10_000;

/**
 * Small fixed-window rate limiter.
 *
 * State is in-memory and therefore per process: a single Render instance is
 * fine, but horizontal scaling requires a shared store (e.g. Redis). The map is
 * bounded and expired buckets are pruned on a timer that never keeps the
 * process alive.
 */
export function createRateLimiter({
  limit,
  windowMs = DEFAULT_RATE_LIMIT_WINDOW_MS,
  maxEntries = DEFAULT_MAX_ENTRIES,
  keyGenerator = (req) => req.ip ?? 'unknown',
  now = () => Date.now(),
  autoCleanup = true,
} = {}) {
  if (!Number.isInteger(limit) || limit < 1) {
    throw new TypeError('createRateLimiter requires a positive integer limit.');
  }

  const buckets = new Map();

  function prune(current) {
    for (const [key, bucket] of buckets) {
      if (bucket.resetAt <= current) buckets.delete(key);
    }

    // Still bounded under a flood of unique keys: evict the oldest entries.
    for (const key of buckets.keys()) {
      if (buckets.size <= maxEntries) break;
      buckets.delete(key);
    }
  }

  if (autoCleanup) {
    const timer = setInterval(() => prune(now()), windowMs);
    timer.unref?.();
  }

  function rateLimiter(req, res, next) {
    const current = now();
    const key = keyGenerator(req);
    let bucket = buckets.get(key);

    if (!bucket || bucket.resetAt <= current) {
      bucket = { count: 0, resetAt: current + windowMs };
      buckets.set(key, bucket);
    }

    bucket.count += 1;

    if (bucket.count > limit) {
      const retryAfterSeconds = Math.max(1, Math.ceil((bucket.resetAt - current) / 1000));
      res.setHeader('Retry-After', String(retryAfterSeconds));
      next(new AppError(429, 'RATE_LIMITED', 'Too many requests. Please try again later.'));
      return;
    }

    if (buckets.size > maxEntries) prune(current);
    next();
  }

  rateLimiter.reset = () => buckets.clear();
  rateLimiter.size = () => buckets.size;
  rateLimiter.prune = () => prune(now());

  return rateLimiter;
}
