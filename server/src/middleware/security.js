import helmet from 'helmet';

/**
 * Secure HTTP response headers.
 *
 * Helmet's default Content-Security-Policy is appropriate for the current
 * API-only service. It must be revisited when this service starts serving
 * the built Vite frontend, per the backend architecture plan.
 */
export function securityMiddleware() {
  return helmet();
}
