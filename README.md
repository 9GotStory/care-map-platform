# React + Cloudflare Workers + D1 Starter Template

A lean, offline-first, multi-agent-ready full-stack TypeScript starter template for **Cloudflare Workers + D1 (Free Tier)**.

Designed around a clear boundary between a standalone **Base Template** (100% offline verification, zero credentials) and a **Connected Project** (isolated Staging and Production environments with safe D1 migrations).

## Highlights

- **Single Worker + Static Assets** — Serves the React SPA and `/api/*` Hono backend from one Cloudflare Worker (`@cloudflare/vite-plugin`), eliminating CORS and monorepo overhead ([ADR-0001](./docs/adr/0001-single-worker-static-assets.md)).
- **Offline-First Verification Gate** — `pnpm verify` runs typecheck, lint, formatting, client/shared tests, Worker + in-memory D1 integration tests, and production builds **100% offline** with no Cloudflare account or `.dev.vars`.
- **Lean, Zero-Codegen Stack** — React Router v8 (Library mode), Hono RPC (`hc<AppType>`), Zod validation, and parameterized Raw SQL with native Wrangler D1 migrations ([ADR-0002](./docs/adr/0002-raw-sql-wrangler-migrations.md)).
- **Multi-Agent & Worktree Ready** — Vendor-agnostic `AGENTS.md`, per-worktree `.wrangler/state` D1 isolation, configurable `PORT` for parallel dev servers, and strict runtime import boundaries enforced via ESLint + split `tsconfig` files.
- **Safe Staging & Production Promotion** — Single `wrangler.jsonc` with explicit `env.staging` and `env.production`, placeholder-guarded `Deployment Preflight`, migration-before-deploy workflows, and `/api/health` smoke checks.

## Tech Stack

| Layer                  | Technology                                                                                                    |
| ---------------------- | ------------------------------------------------------------------------------------------------------------- |
| **Runtime**            | Node.js 26 LTS (`.nvmrc`), pnpm 12, Cloudflare Workers (`nodejs_compat`)                                      |
| **Frontend**           | React 19, Vite 8, TypeScript 6, Tailwind CSS v4, shadcn/ui, React Router v8 (Library mode), TanStack Query v5 |
| **Backend & API**      | Hono, Hono RPC (`hc<AppType>`), `@hono/zod-validator`, Zod v4, `secureHeaders()`                              |
| **Database**           | Cloudflare D1 (SQLite), parameterized Raw SQL repositories, native Wrangler migrations (`migrations/*.sql`)   |
| **Quality & Testing**  | ESLint 10 (Flat Config), Prettier 3, Vitest 5, React Testing Library, `@cloudflare/vitest-plugin`             |
| **CI / CD & Security** | GitHub Actions (`ci.yml`, `deploy-staging.yml`, `deploy-production.yml`), Gitleaks, Dependabot                |

## Repository Structure

```text
.
├── .github/
│   ├── workflows/
│   │   ├── ci.yml                  # Offline Verification Gate + Gitleaks secret scan
│   │   ├── deploy-staging.yml      # Main branch → Staging (guarded by ENABLE_CLOUDFLARE_DEPLOY)
│   │   └── deploy-production.yml   # Manual dispatch / v* tag → Production (with approval)
│   ├── PULL_REQUEST_TEMPLATE.md
│   └── dependabot.yml
├── docs/
│   ├── adr/                        # Architecture Decision Records
│   └── deployment.md               # Base Template → Connected Project promotion guide
├── migrations/
│   └── 0001_init.sql               # Initial D1 SQL migration (items table)
├── scripts/
│   ├── deployment-preflight.mjs    # Fails fast if staging/production placeholders remain
│   └── seed.sql                    # Idempotent local development seed data
├── src/
│   ├── client/                     # React SPA (browser DOM boundary)
│   │   ├── components/ui/          # Minimal shadcn/ui primitives (Button, Card, Badge)
│   │   ├── features/items/         # TanStack Query options & mutations
│   │   ├── lib/                    # Hono RPC client (api.ts) & cn() helper (utils.ts)
│   │   └── routes/                 # Starter routes (/ and /health)
│   ├── shared/                     # Runtime-agnostic Zod schemas & domain types
│   └── worker/                     # Cloudflare Worker runtime boundary
│       ├── repositories/           # Parameterized Raw SQL D1 repositories
│       ├── test/                   # Auto-applied in-memory D1 migration test setup
│       ├── app.ts                  # Hono API (/api/health, /api/items, uniform JSON errors)
│       └── index.ts                # Worker entrypoint
├── AGENTS.md                       # Multi-agent operating guide & quality rules
├── GLOSSARY.md                     # Canonical domain vocabulary
├── wrangler.jsonc                  # Local-only top-level + env.staging / env.production
└── tsconfig.*.json                 # Split client, worker, and node TypeScript configs
```

## How to Use This Template

### 1. Create a New Repository

Click **Use this template → Create a new repository** on GitHub, or create and clone it directly with the GitHub CLI:

```bash
gh repo create my-app --template 9GotStory/react-cf-d1-starter-template --private --clone
cd my-app
```

### 2. Initialize & Verify Offline (Base Template)

Prerequisites: **Node.js 26+** and **pnpm**. No Cloudflare account, API tokens, or `.dev.vars` are needed.

```bash
pnpm install
pnpm db:migrate:local
pnpm db:seed:local
pnpm verify
pnpm dev
```

Visit `http://localhost:5173` (or run `PORT=5174 pnpm dev` when working across parallel git worktrees).

### 3. Customize Project Metadata

1. Update `"name"` in [package.json](./package.json).
2. Update the local, staging, and production Worker names in [wrangler.jsonc](./wrangler.jsonc).
3. Regenerate Worker types and re-verify:

```bash
pnpm cf-typegen
pnpm verify
```

### 4. Replace the Starter Slice with Your Domain

The starter ships with a minimal `items` vertical slice (`GET /api/health`, `GET/POST /api/items`, `/` and `/health` routes) to prove the full stack end-to-end. Replace or extend it across these files:

- **Schema & validation**: `src/shared/schemas/item.ts`
- **SQL migration & local seed**: `migrations/0001_init.sql`, `scripts/seed.sql`
- **D1 Raw SQL repository & API routes**: `src/worker/repositories/items-repository.ts`, `src/worker/app.ts`
- **TanStack Query hooks & UI routes**: `src/client/features/items/queries.ts`, `src/client/routes/`
- **Tests**: `src/shared/schemas/item.test.ts`, `src/client/App.test.tsx`, `src/worker/app.test.ts`

> Unknown `/api/*` paths always return JSON `404` (`run_worker_first: ["/api/*"]`) with `{ error: { code, message, details? } }`, while non-API routes serve the React SPA.

### 5. Promote to a Connected Project (Staging & Production)

When ready to deploy to Cloudflare Workers + D1 (Free Tier), follow **[docs/deployment.md](./docs/deployment.md)**:

1. Create separate Staging and Production D1 databases (`wrangler d1 create`).
2. Replace `REPLACE_WITH_*` placeholders in `env.staging` and `env.production` inside [wrangler.jsonc](./wrangler.jsonc), keeping the top-level local D1 ID untouched.
3. Verify with `pnpm preflight:staging` and `pnpm preflight:production`.
4. Configure GitHub Environments (`staging` and `production` with required reviewers), add `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `APP_URL`, and set repository variable `ENABLE_CLOUDFLARE_DEPLOY=true`.

## Scripts

| Command                             | Description                                                                                     |
| ----------------------------------- | ----------------------------------------------------------------------------------------------- |
| `pnpm dev`                          | Start Vite + local Cloudflare Worker & D1 (`PORT=<port> pnpm dev` supported)                    |
| `pnpm build`                        | Build production Worker and Client bundles                                                      |
| `pnpm preview`                      | Preview the production build locally                                                            |
| `pnpm verify`                       | **Verification Gate**: `typecheck` → `lint` → `format:check` → `test` → `build` (100% offline)  |
| `pnpm typecheck`                    | Run strict `tsc --noEmit` across `client`, `worker`, and `node` tsconfigs                       |
| `pnpm lint`                         | Run ESLint 10 Flat Config (TS, React Hooks, TanStack Query, runtime boundary rules)             |
| `pnpm format` / `pnpm format:check` | Format or check formatting with Prettier                                                        |
| `pnpm test`                         | Run `test:client` (Vitest + RTL) and `test:worker` (`@cloudflare/vitest-plugin` + in-memory D1) |
| `pnpm db:migrate:local`             | Apply `migrations/*.sql` to local `.wrangler/state` D1                                          |
| `pnpm db:seed:local`                | Execute `scripts/seed.sql` against local D1                                                     |
| `pnpm db:reset:local`               | Wipe local D1 state and re-apply all migrations                                                 |
| `pnpm cf-typegen`                   | Regenerate `worker-configuration.d.ts` from `wrangler.jsonc`                                    |
| `pnpm preflight:staging`            | Run `Deployment Preflight` checks for `env.staging`                                             |
| `pnpm preflight:production`         | Run `Deployment Preflight` checks for `env.production`                                          |

## Adding UI Components (shadcn/ui)

shadcn/ui is preconfigured for Tailwind CSS v4 ([components.json](./components.json)) with minimal starter primitives (`Button`, `Card`, `Badge`). Add more components anytime:

```bash
pnpm dlx shadcn@latest add input dialog toast
```

## Multi-Agent & Worktree Workflow

- Read [AGENTS.md](./AGENTS.md) and [GLOSSARY.md](./GLOSSARY.md) before making changes.
- Each git worktree maintains its own `.wrangler/state` directory for local D1 isolation.
- Run parallel dev servers on distinct ports (`PORT=5174 pnpm dev`).
- Use external `playwright-cli` against `pnpm dev` for live browser/DOM verification without adding `@playwright/test` to `package.json`.

## Documentation

- [GLOSSARY.md](./GLOSSARY.md) — Canonical domain terms (`Base Template`, `Connected Project`, `Verification Gate`, `Deployment Preflight`)
- [CODING_STANDARDS.md](./CODING_STANDARDS.md) — TypeScript, API, D1, UI, and testing standards
- [AGENTS.md](./AGENTS.md) — Multi-agent conventions, boundaries, and Verification Gate rules
- [docs/deployment.md](./docs/deployment.md) — Promoting to Staging & Production on Cloudflare Workers + D1
- [docs/adr/0001-single-worker-static-assets.md](./docs/adr/0001-single-worker-static-assets.md) — Single Worker with Static Assets
- [docs/adr/0002-raw-sql-wrangler-migrations.md](./docs/adr/0002-raw-sql-wrangler-migrations.md) — Raw SQL with Native Wrangler D1 Migrations

## License

[MIT](./LICENSE)
