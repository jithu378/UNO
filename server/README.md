# UMO Backend

Node.js + Express backend service for UMO by JB Devs.

This is the **foundation + sessions** phase: HTTP server, environment
configuration, health endpoint, request logging, security headers, error
handling, and secure opaque session management. Accounts, profiles, usernames,
friends, rooms, and game logic are implemented in later phases — see the backend
architecture plan.

## Requirements

- Node.js >= 20.11 (tested on Node 24)

## Getting started

```bash
cd server
npm install
copy .env.example .env   # optional; sensible defaults apply without it
npm run dev              # start with watch mode
npm start                # start without watch mode
```

The server listens on `PORT` (default `3001`) on all interfaces.

## Scripts

| Script | Purpose |
|---|---|
| `npm run dev` | Start with automatic reload (`node --watch`) |
| `npm start` | Start for production (used by Render) |
| `npm run lint` | Lint server sources with ESLint |
| `npm test` | Run the built-in `node:test` smoke tests |

## MongoDB connection

- The connection string is read from `MONGODB_URI` (see `.env.example`).
- On startup, the backend connects **before** accepting HTTP traffic.
- A failed initial connection is logged with a sanitized descriptor (scheme,
  host, database — never credentials) and the process exits with code 1, so
  the platform restarts it.
- After a successful connection, Mongoose handles automatic reconnection for
  transient drops; both events are logged without credentials.
- `MONGODB_URI` is **required** when `NODE_ENV=production` and optional in
  development/test, where the server starts without a database and `/health`
  reports `"database": "not_configured"`.
- Use a dedicated, least-privilege Atlas database user — never `atlasAdmin` —
  and restrict Atlas network access to the deployed service.

## Endpoints

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/health` | Liveness probe (also mounted at `/api/v1/health`) |
| `POST` | `/api/v1/sessions` | Create an anonymous session, or reuse the current one |
| `DELETE` | `/api/v1/sessions/current` | Log out the current device |
| `DELETE` | `/api/v1/sessions` | Log out every device linked to the player |

Response shape follows the agreed API contract (`database` is one of
`connected`, `unavailable`, `not_configured`):

```json
{
  "data": {
    "status": "ok",
    "service": "umo-backend",
    "environment": "development",
    "database": "connected",
    "uptimeSeconds": 3,
    "timestamp": "..."
  },
  "meta": { "requestId": "..." }
}
```

## Sessions

UMO creates sessions automatically; there is no email/password login yet.

- **Opaque, server-side sessions.** The backend generates 32 random bytes
  (43-character base64url), stores only a SHA-256 hash in the `sessions`
  collection, and returns the raw token **only** in the `umo_session` cookie.
- **Cookie:** `HttpOnly`, `SameSite=Lax`, `Path=/`, no `Domain`, `Secure` in
  production, `Max-Age` of 400 days. The cookie is renewed on every successful
  session resolution without changing the token or writing to MongoDB.
- **No inactivity expiry for player sessions.** Anonymous onboarding sessions
  expire after 7 days through a TTL index. Binding a session to a player clears
  that expiry, so the session persists across browser and app restarts.
- **Multiple devices.** Each device has its own session row. Logging out
  deletes only the current session; logout-all deletes every session linked to
  the player. Neither operation ever deletes the Player account or statistics.
- **No automatic token rotation.** Clearing browser data can lose access to the
  account, by design; future username/password authentication can add recovery.
- **CORS/CSRF.** Credentialed CORS allows only exact origins from
  `CORS_ORIGINS` plus `PUBLIC_ORIGIN` (`http://localhost:5173` and
  `http://127.0.0.1:5173` outside production). State-changing requests must
  carry an allowed `Origin` (required in production) and use
  `application/json` when they have a body.
- **Rate limits (per IP, in-memory):** 10 session creations/minute and 30
  logout requests/minute. Exceeding a limit returns `429 RATE_LIMITED` with
  `Retry-After`. Horizontal scaling will require a shared store.
- **Database outages** return `503 DATABASE_UNAVAILABLE`; they are never
  treated as an unauthenticated request.

In production, set `PUBLIC_ORIGIN` (recommended) or `CORS_ORIGINS`, otherwise
state-changing requests without a matching origin are rejected.

## Environment variables

See `.env.example`. All variables are optional locally with safe defaults;
invalid values fail fast at startup. `MONGODB_URI` and realtime-specific
variables are **not** required yet and will be validated once their
integration phases begin.

## Deployment (Render free web service)

- **Root directory:** `server`
- **Build command:** `npm ci`
- **Start command:** `npm start`
- **Health check path:** `/health`
- Render injects `PORT`; the server binds `0.0.0.0` and honours it.

Set `NODE_ENV=production` and the remaining variables from `.env.example` in
the Render dashboard. Never commit a real `.env`.

## Future integration points

- **Socket.IO:** attach to the same `http.Server` in `src/server.js` (see the
  marked comment) so REST and realtime share one listener and port.
- **MongoDB models:** the connection layer lives in `src/config/db.js`
  (`connectDB`, `disconnectDB`, `getDatabaseStatus`). Account/profile and
  other Mongoose models register against this connection in later phases.
- **Domain modules:** add feature routers under `src/routes/` following the
  existing `/api/v1` and envelope conventions.
- **Account routes (next phase):** reuse `resolveSession`, `requireSession`,
  `requirePlayer`, and `bindSessionToPlayer` so identity always comes from the
  validated session document.
