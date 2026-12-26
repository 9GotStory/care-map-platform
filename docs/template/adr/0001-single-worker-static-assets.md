# Single Worker with Static Assets

Status: accepted (configuration file replaced by [ADR-0004](./0004-cloudflare-config-and-cf-cli.md))

We run the React SPA and the `/api/*` Hono API from a single Cloudflare Worker using `@cloudflare/vite-plugin` and Workers Static Assets in a single-package repository. This eliminates cross-origin (CORS) setup, keeps local offline development and deployment in one `wrangler.jsonc`, and fits Cloudflare Free Tier cleanly without monorepo overhead.

## Considered Options

- **Single Worker with Static Assets (Selected):** One deployable unit, zero CORS, fast Vite + Miniflare local loop, minimal configuration surface for humans and AI agents.
- **Split Frontend (Pages/Worker) + Separate API Worker (Monorepo):** Allows independent frontend/backend deploys, but adds CORS, two deployment pipelines, and workspace/tooling complexity that conflicts with a lean starter.

## Consequences

- Frontend and API deploy atomically per environment (`staging` / `production`), which simplifies version compatibility for Hono RPC (`hc<AppType>`).
- Static asset fallback must explicitly exclude `/api/*` so unknown API routes return structured JSON 404s instead of `index.html`.
