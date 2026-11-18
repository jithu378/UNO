# UMO Backend

Node.js + Express backend service for UMO by JB Devs.

This is the **foundation + sessions + player accounts** phase: HTTP server,
environment configuration, health endpoint, request logging, security headers,
error handling, secure opaque session management, and player accounts with
profile and username management. Friends, rooms, and game logic are implemented
in later phases — see the backend architecture plan.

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
| `POST` | `/api/v1/players` | Create a player account from the anonymous session |
| `GET` | `/api/v1/players/me` | Get the session-linked player |
| `PATCH` | `/api/v1/players/me` | Update display name and avatar |
| `POST` | `/api/v1/players/me/username` | Register the initial username |
| `PUT` | `/api/v1/players/me/username` | Change the username |
| `GET` | `/api/v1/usernames/:username/availability` | Advisory username availability |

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

## Client IP resolution and proxy trust

Rate limiting keys on the **validated client IP** resolved by
`src/middleware/clientIp.js` (`req.clientIp`), never on raw forwarded headers
or on Express `req.ip`/`req.ips` (hop-count based and unsuitable for identity).

- **`CLIENT_IP_SOURCE=socket` (default, local development):** the TCP socket
  address is used; forwarded headers are ignored entirely. Works with the Vite
  dev/preview proxies (`/api` → `http://127.0.0.1:3001`) with no secret.
- **`CLIENT_IP_SOURCE=forwarded`:** forwarded-IP headers
  (`CLIENT_IP_HEADER`, preferring `x-vercel-forwarded-for`, with `x-forwarded-for`
  and `x-real-ip` as fallbacks) are trusted **only** when the request carries
  the `x-umo-proxy-secret` header matching `UMO_PROXY_SECRET`, compared with a
  timing-safe equality check. Duplicate or comma-joined secret values are
  rejected. IP values are validated with `net.isIP` and IPv4-mapped IPv6
  addresses are normalized to plain IPv4. Requests that fail validation fall
  back to the socket address — never to a client-controlled value — so the
  worst case is a shared rate-limit bucket, not IP spoofing.
- **`PROXY_ENFORCE=true`:** requests without a valid secret are rejected with
  `403 UNTRUSTED_PROXY_REQUEST`, except `/health` and `/api/v1/health`, which
  stay directly reachable for Render health checks. Enforcement requires
  forwarded mode and a secret (the server refuses to start otherwise).
- **Production safety:** production refuses to start with forwarded-IP mode
  enabled but no secret configured.

## Vercel proxy architecture

The browser-facing API origin is Vercel, which proxies `/api/*` to the Render
backend (see the root `vercel.json`):

```json
{
  "routes": [
    {
      "src": "/api/(.*)",
      "dest": "https://umo-api.onrender.com/api/$1",
      "transforms": [
        {
          "type": "request.headers",
          "op": "set",
          "target": { "key": "x-umo-proxy-secret" },
          "args": "$UMO_PROXY_SECRET",
          "env": ["UMO_PROXY_SECRET"]
        }
      ]
    }
  ]
}
```

- The legacy `routes` property with a `request.headers` `set` transform is the
  only `vercel.json` mechanism that can attach a secret request header to an
  external proxy; higher-level `rewrites` cannot.
- `op: "set"` replaces any client-supplied `x-umo-proxy-secret` value, so
  browsers cannot forge the secret.
- `UMO_PROXY_SECRET` is expanded from the Vercel project environment at request
  time and is never exposed to the browser bundle. It is a Render- and
  Vercel-side variable only — not a Vite (`VITE_*`) variable.
- `Cache-Control: no-store` and `CDN-Cache-Control: no-store` are applied to
  `/api/*` responses so the Vercel CDN never caches API responses.
- `.vercelignore` excludes the `server/` directory from Vercel deployments;
  the backend deploys to Render only.

### Deployment ordering

1. Create/configure the Render service (existing) and the staging Render
   service (`umo-staging`, separate Atlas database `umo_staging`).
2. Generate a secret (`openssl rand -hex 32`) and set it as `UMO_PROXY_SECRET`
   in **both** the Vercel project environment and the Render environment
   (matching values per environment: production and staging must differ).
3. Set `CLIENT_IP_SOURCE=forwarded`, `CLIENT_IP_HEADER=x-vercel-forwarded-for`,
   and `PUBLIC_ORIGIN`/`CORS_ORIGINS` to the Vercel origins on Render.
4. Deploy the frontend to Vercel. `PROXY_ENFORCE` stays `false` until the
   proxied pipeline is verified end to end (proxy secret present, forwarded IP
   resolution, sessions, and rate limiting) on staging.
5. Only after verification, set `PROXY_ENFORCE=true` on the Render service and
   redeploy.

## Player accounts

An anonymous session can create exactly one player account; afterward the same
session represents that player. All identity comes from the validated session —
a player ID is an identifier and is never accepted as a credential.

- **`POST /api/v1/players`** requires an anonymous session and a JSON body with
  `displayName` (2–20 characters) and `avatarId` (one of the approved avatars),
  plus an optional `username`. The `playerId` is generated on the server by the
  Player model; client-supplied IDs, statistics, counters, and timestamps are
  rejected with `400 VALIDATION_ERROR`.
- **Transactional creation.** The player document and the session binding are
  written in one MongoDB transaction (`startSession` + `withTransaction`). If
  either write fails the transaction aborts and no partial account remains;
  there is no non-transactional fallback. **Account creation therefore requires
  a replica set**, which MongoDB Atlas provides. A self-hosted standalone
  MongoDB cannot create accounts.
- **`GET` / `PATCH /api/v1/players/me`** read and update only the
  session-linked player. `PATCH` accepts only `displayName` and `avatarId`;
  every other field — including `playerId`, `username`, `matchesCompleted`,
  `usernameChangeCount`, and `createdAt` — is rejected.
- **Public player fields** are limited to `playerId`, `username` (null when
  none), `displayName`, `avatarId`, and `createdAt`. Session data, match
  statistics, counters, and internal MongoDB fields are never serialized.

### Username rules

- 3–16 characters, lowercase letters, digits, and underscores; input is
  trimmed and lowercased before validation. A unique case-insensitive index is
  authoritative, and duplicate keys return `409 USERNAME_TAKEN`.
- **`POST /api/v1/players/me/username`** sets the initial username for an
  account that has none. It does not increment the change counter. If a
  username already exists the response is `409 USERNAME_ALREADY_SET`.
- **`PUT /api/v1/players/me/username`** changes an existing username:
  - The **first** explicit change (`usernameChangeCount === 0`) is free.
  - From the second change onward, **both** conditions are required: 30 rolling
    days since the last change **and** 10 additional completed matches recorded
    by the server since then. Ineligible requests return
    `403 USERNAME_CHANGE_NOT_ELIGIBLE` with a reason.
  - Eligibility is read from the server document and enforced again in an
    atomic conditional update, so concurrent requests cannot both consume the
    same eligibility. The counter is incremented, the timestamp updated, and
    the match count snapshotted after every successful change; the previous
    username is released immediately.
- **`GET /api/v1/usernames/:username/availability`** works with any valid
  session (anonymous or player) and returns only
  `{ username, available }` — never the owning account. It is advisory; enforce
  uniqueness through the database index.

Account creation is rate limited to 5 requests/hour/IP, explicit username
writes to 10/hour/IP, and availability checks to 60/minute/IP (in-memory, per
IP). Exceeding a limit returns `429 RATE_LIMITED` with `Retry-After`.

## Environment variables

See `.env.example`. All variables are optional locally with safe defaults;
invalid values fail fast at startup. The proxy-trust variables
(`CLIENT_IP_SOURCE`, `CLIENT_IP_HEADER`, `UMO_PROXY_SECRET`, `PROXY_ENFORCE`)
default to socket mode with enforcement off, so local development and current
deployment behaviour are unchanged. `MONGODB_URI` and realtime-specific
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
- **Player account routes:** `src/routes/player.routes.js` and
  `src/routes/username.routes.js` build on `resolveSession`, `requireSession`,
  `requirePlayer`, and `bindSessionToPlayer`, with business logic in
  `src/services/player.service.js`. Reuse the same layering for match and room
  features.
