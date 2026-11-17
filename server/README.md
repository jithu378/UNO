# UMO Backend

Node.js + Express backend service for UMO by JB Devs.

This is the **foundation phase** only: HTTP server, environment configuration,
health endpoint, request logging, security headers, and error handling.
Accounts, profiles, usernames, friends, rooms, and game logic are implemented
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

## Endpoints

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/health` | Liveness probe (also mounted at `/api/v1/health`) |

Response shape follows the agreed API contract:

```json
{
  "data": { "status": "ok", "service": "umo-backend", "environment": "development", "uptimeSeconds": 3, "timestamp": "..." },
  "meta": { "requestId": "..." }
}
```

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
- **MongoDB:** add connection handling in `src/config/` and readiness checks
  to the health endpoint when the persistence phase begins.
- **Domain modules:** add feature routers under `src/routes/` following the
  existing `/api/v1` and envelope conventions.
