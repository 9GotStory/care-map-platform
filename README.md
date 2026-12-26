# React + Cloudflare Workers + D1 Starter Template

A lean, offline-first, multi-agent-ready full-stack TypeScript starter template for **Cloudflare Workers + D1 (Free Tier)**.

Designed around a clear boundary between a standalone **Base Template** (100% offline verification, zero credentials) and a **Connected Project** (isolated Staging and Production environments with safe D1 migrations).

## Highlights

- **Single Worker + Static Assets** — Serves the React SPA and `/api/*` Hono backend from one Cloudflare Worker (`@cloudflare/vite-plugin`), eliminating CORS and monorepo overhead ([ADR-0001](./docs/adr/0001-single-worker-static-assets.md)).
- **Offline-First Verification Gate** — `pnpm verify` runs typecheck, lint, formatting, client/shared tests, Worker + in-memory D1 integration tests, and production builds **100% offline** with no Cloudflare account or `.dev.vars`.
- **Lean, Zero-Codegen Stack** — React Router v8 (Library mode), Hono RPC (`hc<AppType>`), Zod validation, and parameterized Raw SQL with native D1 migrations ([ADR-0002](./docs/adr/0002-raw-sql-wrangler-migrations.md)).
- **Multi-Agent & Worktree Ready** — Global-First governance with canonical `AGENTS.md` (plus single-line `CLAUDE.md` import), read-on-demand execution workflow ([ADR-0003](./docs/adr/0003-global-first-multi-agent-and-frontend-design-baseline.md)), per-worktree `.cloudflare/state` D1 isolation, configurable `PORT` for parallel dev servers, and strict runtime import boundaries enforced via ESLint + split `tsconfig` files.
- **Safe Staging & Production Promotion** — Single typed `cloudflare.config.ts` with explicit `staging` and `prod` modes ([ADR-0004](./docs/adr/0004-cloudflare-config-and-cf-cli.md)), placeholder-guarded `Deployment Preflight`, migration-before-deploy workflows, and `/api/health` smoke checks.

## Tech Stack

| Layer                  | Technology                                                                                                    |
| ---------------------- | ------------------------------------------------------------------------------------------------------------- |
| **Runtime**            | Node.js 26 LTS (`.nvmrc`), pnpm 12, Cloudflare Workers (`nodejs_compat`)                                      |
| **Frontend**           | React 19, Vite 8, TypeScript 6, Tailwind CSS v4, shadcn/ui, React Router v8 (Library mode), TanStack Query v5 |
| **Backend & API**      | Hono, Hono RPC (`hc<AppType>`), `@hono/zod-validator`, Zod v4, `secureHeaders()`                              |
| **Database**           | Cloudflare D1 (SQLite), parameterized Raw SQL repositories, native D1 migrations (`migrations/*.sql`)         |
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
│   ├── adr/                        # Architecture Decision Records (ADR-0001..0004)
│   ├── agents/                     # Repository Matt Pocock config (issue tracker, triage, domain)
│   ├── agent-workflow.md           # Read-on-demand proportional workflow & 3-tier UI overlay
│   ├── deployment.md               # Base Template → Connected Project promotion guide
│   └── recipes/                    # Optional how-tos: sign-in, scheduled jobs, D1 backup
├── migrations/
│   └── 0001_init.sql               # Initial D1 SQL migration (items table)
├── public/
│   └── _headers                    # Security headers for static assets (SPA pages)
├── scripts/
│   ├── deployment-preflight.mjs    # Checks the staging/production build output before deploy
│   ├── init-project.mjs            # Renames the package and Workers for a new project
│   └── seed.sql                    # Idempotent local development seed data
├── src/
│   ├── client/                     # React SPA (browser DOM boundary)
│   │   ├── components/             # App components (error-boundary.tsx)
│   │   │   └── ui/                 # Minimal shadcn/ui primitives (Button, Card, Badge)
│   │   ├── features/items/         # TanStack Query options & mutations
│   │   ├── lib/                    # Hono RPC client (api.ts) & cn() helper (utils.ts)
│   │   └── routes/                 # Starter routes (/, /health, and the 404 page)
│   ├── shared/                     # Runtime-agnostic Zod schemas & domain types
│   └── worker/                     # Cloudflare Worker runtime boundary
│       ├── repositories/           # Parameterized Raw SQL D1 repositories
│       ├── test/                   # Auto-applied in-memory D1 migration test setup
│       ├── app.ts                  # Hono API (/api/health, /api/items, uniform JSON errors)
│       └── index.ts                # Worker entrypoint
├── AGENTS.md                       # Canonical multi-agent operating guide (SSOT)
├── CLAUDE.md                       # Single-line @AGENTS.md adapter for Claude Code
├── CODING_STANDARDS.md             # TypeScript, API, D1, UI, and testing standards
├── GLOSSARY.md                     # Canonical domain vocabulary
├── cloudflare.config.ts            # Local (default), staging, and prod Worker configuration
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

Rename the package and the local, staging, and production Workers in one step, then re-verify:

```bash
pnpm init:project my-app
pnpm verify
```

This sets `"name"` in [package.json](./package.json) and the Worker names in [cloudflare.config.ts](./cloudflare.config.ts) to `my-app-local`, `my-app-staging`, and `my-app-production`.

### 4. Replace the Starter Slice with Your Domain

The starter ships with a minimal `items` vertical slice (`GET /api/health`, `GET/POST /api/items`, `/` and `/health` routes) to prove the full stack end-to-end. Replace or extend it across these files:

- **Schema & validation**: `src/shared/schemas/item.ts`, `src/shared/schemas/health.ts` (the Worker validates requests and the client validates API responses against these)
- **SQL migration & local seed**: `migrations/0001_init.sql`, `scripts/seed.sql`
- **D1 Raw SQL repository & API routes**: `src/worker/repositories/items-repository.ts`, `src/worker/app.ts`
- **TanStack Query hooks & UI routes**: `src/client/features/items/queries.ts`, `src/client/routes/`
- **Tests**: `src/shared/schemas/item.test.ts`, `src/client/App.test.tsx`, `src/worker/app.test.ts`

> Unknown `/api/*` paths always return JSON `404` (`runWorkerFirst: ['/api/*']`) with `{ error: { code, message, details? } }`, while non-API routes serve the React SPA. Unknown SPA paths render the client-side 404 page (`src/client/routes/not-found-page.tsx`), and a page that throws while rendering is replaced by the error boundary fallback (`src/client/components/error-boundary.tsx`), which logs to the console only.

### 5. Promote to a Connected Project (Staging & Production)

When ready to deploy to Cloudflare Workers + D1 (Free Tier), follow **[docs/deployment.md](./docs/deployment.md)**:

1. Create separate Staging and Production D1 databases (`cf d1 create`).
2. Replace `REPLACE_WITH_*` placeholders in the `staging` and `prod` modes inside [cloudflare.config.ts](./cloudflare.config.ts), keeping the local D1 ID untouched.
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
| `pnpm db:migrate:local`             | Apply `migrations/*.sql` to local `.cloudflare/state` D1                                        |
| `pnpm db:seed:local`                | Execute `scripts/seed.sql` against local D1                                                     |
| `pnpm db:reset:local`               | Wipe local D1 state and re-apply all migrations                                                 |
| `pnpm cf-typegen`                   | Regenerate `.cloudflare/types/` from `cloudflare.config.ts`                                     |
| `pnpm init:project <name>`          | Rename the package and the local, staging, and production Workers                               |
| `pnpm preflight:staging`            | Build with `--mode staging` and run `Deployment Preflight`                                      |
| `pnpm preflight:production`         | Build with `--mode prod` and run `Deployment Preflight`                                         |

## Adding UI Components (shadcn/ui)

shadcn/ui is preconfigured for Tailwind CSS v4 ([components.json](./components.json)) with minimal starter primitives (`Button`, `Card`, `Badge`). Add more components anytime:

```bash
pnpm dlx shadcn@latest add input dialog toast
```

## Multi-Agent & Worktree Workflow

- Read [AGENTS.md](./AGENTS.md) (`CLAUDE.md` imports `@AGENTS.md`) and [GLOSSARY.md](./GLOSSARY.md) before making changes; load [docs/agent-workflow.md](./docs/agent-workflow.md) on demand for task routing, the impact-driven 3-tier UI overlay, and optional Global Skills setup.
- The `Base Template` uses a Global-First skills model ([ADR-0003](./docs/adr/0003-global-first-multi-agent-and-frontend-design-baseline.md)) with zero bundled repository skills and zero AI or network dependencies required to run `pnpm verify`.
- Each git worktree maintains its own `.cloudflare/state` directory for local D1 isolation.
- Run parallel dev servers on distinct ports (`PORT=5174 pnpm dev`).
- Use external `playwright-cli` against `pnpm dev` for live browser/DOM verification without adding `@playwright/test` to `package.json`.

## Documentation

- [GLOSSARY.md](./GLOSSARY.md) — Canonical domain terms (`Base Template`, `Connected Project`, `Verification Gate`, `Deployment Preflight`)
- [CODING_STANDARDS.md](./CODING_STANDARDS.md) — TypeScript, API, D1, UI, and testing standards
- [AGENTS.md](./AGENTS.md) — Canonical multi-agent operating guide, Hard Guardrails, and Verification Gate rules
- [docs/agent-workflow.md](./docs/agent-workflow.md) — Read-on-demand proportional execution workflow, 3-tier UI overlay, and optional Global Skills bootstrap
- [docs/agents/issue-tracker.md](./docs/agents/issue-tracker.md) — Repository issue tracker config (plus [domain docs](./docs/agents/domain.md) and [triage labels](./docs/agents/triage-labels.md))
- [docs/deployment.md](./docs/deployment.md) — Promoting to Staging & Production on Cloudflare Workers + D1
- [docs/recipes/](./docs/recipes/README.md) — Optional how-tos: sign-in with Cloudflare Access, scheduled jobs, D1 backup and restore
- [docs/adr/0001-single-worker-static-assets.md](./docs/adr/0001-single-worker-static-assets.md) — Single Worker with Static Assets
- [docs/adr/0002-raw-sql-wrangler-migrations.md](./docs/adr/0002-raw-sql-wrangler-migrations.md) — Raw SQL with Native Wrangler D1 Migrations
- [docs/adr/0003-global-first-multi-agent-and-frontend-design-baseline.md](./docs/adr/0003-global-first-multi-agent-and-frontend-design-baseline.md) — Global-First Multi-Agent and Frontend Design Baseline
- [docs/adr/0004-cloudflare-config-and-cf-cli.md](./docs/adr/0004-cloudflare-config-and-cf-cli.md) — `cloudflare.config.ts` and the `cf` CLI

## License

[MIT](./LICENSE)
