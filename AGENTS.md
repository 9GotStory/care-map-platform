# Agent Operating Guide

This repository is a vendor-agnostic, multi-agent-ready starter template for React (Vite) + TypeScript + Tailwind CSS v4 + shadcn/ui + TanStack Query on Cloudflare Workers + D1.

Read `GLOSSARY.md`, `CODING_STANDARDS.md`, and `docs/adr/` before making architectural changes.

## Repository Map

- `src/client/` — React SPA (React Router v8 Library mode, TanStack Query, shadcn/ui under `components/ui/`, Hono RPC client in `lib/api.ts`).
- `src/worker/` — Cloudflare Worker (Hono API under `/api/*`, parameterized Raw SQL repositories under `repositories/`).
- `src/shared/` — Runtime-agnostic Zod schemas and shared types (no React, DOM, or Worker imports).
- `migrations/` — D1 SQL migrations (`0001_*.sql`), applied with `cf d1 migrations apply`.
- `cloudflare.config.ts` — Worker configuration for every environment, selected with `--mode` (`docs/adr/0004-cloudflare-config-and-cf-cli.md`).
- `scripts/` — Local seed SQL (`seed.sql`), `Deployment Preflight` script (`deployment-preflight.mjs`), and project rename script (`init-project.mjs`).
- `docs/adr/` — Architecture Decision Records.
- `docs/agents/` — Repository Matt Pocock agent configuration (issue tracker, triage labels, domain docs).
- `docs/agent-workflow.md` — Read-on-demand proportional execution workflow, 3-tier UI overlay, and optional Global Skills bootstrap guide.
- `docs/deployment.md` — Promoting a `Base Template` into a `Connected Project`.
- `docs/recipes/` — Optional how-tos for a `Connected Project` (sign-in, scheduled jobs, D1 backup); read on demand and do not apply them to the `Base Template`.

## Quick Routing

For task-specific execution flows (New Project, New Feature, UI Redesign, Bug Fix, Refactoring, Maintenance), impact-driven UI Tier 1–3 selection (skip UI tools on non-UI work; require PO Design Approval before new UI surfaces or major redesigns), Graceful Degradation when skills are missing, or optional Global Skills bootstrap, read `docs/agent-workflow.md` on demand.

## Hard Guardrails

- **Single instruction source & Claude adapter contract**: `AGENTS.md` is the canonical single source of truth for Project Rules across Claude Code, Codex CLI, and Antigravity; `CLAUDE.md` must remain strictly a single-line cross-platform import (`@AGENTS.md`). Whenever Matt Pocock setup skills (`setup-matt-pocock-skills`) or instruction updates run, they **must update only `AGENTS.md` and never edit `CLAUDE.md`**.
- **Global-First skills**: rely on Global Skills rather than bundling skills, lockfiles, project hooks, or vendor directories in the repository; do not add placeholder `PRODUCT.md` or `DESIGN.md` files to the `Base Template`.
- **Runtime boundaries**: enforce strict client (`src/client/`), Worker (`src/worker/`), and shared (`src/shared/`) boundaries per `CODING_STANDARDS.md`.

## Verification Gate (Required)

Run the offline Verification Gate before reporting any task complete:

```bash
pnpm verify
```

`pnpm verify` runs:

1. `pnpm typecheck` (generates Worker types, then checks `tsconfig.client.json`, `tsconfig.worker.json`, `tsconfig.node.json`)
2. `pnpm lint` (ESLint Flat Config)
3. `pnpm format:check` (Prettier)
4. `pnpm test` (Vitest client/shared + `@cloudflare/vitest-plugin` with in-memory D1 migrations)
5. `pnpm build` (Vite production bundle)

All checks must pass **100% offline** with zero Cloudflare credentials or `.dev.vars`.

## Multi-Agent & Worktree Safety

- **Local D1 state** lives in `.cloudflare/state` inside each git worktree, so parallel agents do not collide on database state.
- **Dev server ports**: set `PORT=<unique-port> pnpm dev` when running multiple dev servers across worktrees.
- **Zero-codegen boundaries**: keep React Router in Library mode and Hono RPC (`hc<AppType>`) codegen-free to avoid generated-file merge conflicts.
- **Browser UI checks**: use external `playwright-cli` against `pnpm dev` when visual/DOM verification is needed; do not add `@playwright/test` to `package.json` unless explicitly requested.

## Database & Deployment Rules

- **Raw SQL only**: do not introduce an ORM without an approved ADR superseding `docs/adr/0002-raw-sql-wrangler-migrations.md`.
- **Expand-and-contract migrations**: keep D1 migrations backward-compatible (add columns/tables first, drop in a later release) so Staging/Production deploys remain safe.
- **Never touch remote environments**: never run `cf deploy`, any `cf` resource command without `--local` (`cf` acts on **remote** resources by default), or commit `.dev.vars` / secrets unless explicitly instructed by the user.
- **Type sync**: run `pnpm cf-typegen` after modifying bindings or vars in `cloudflare.config.ts` (`pnpm typecheck` also runs it).

## Agent skills

### Issue tracker

GitHub Issues via `gh` CLI inferred from the Git remote with mandatory Target Repository verification and explicit `--repo` targeting, plus a Local Markdown offline fallback under `.scratch/`. See `docs/agents/issue-tracker.md`.

### Triage labels

Five canonical Matt Pocock triage roles (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`), with no automatic remote label creation during template bootstrap. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context layout using root `GLOSSARY.md` and `docs/adr/`, with multi-context expansion documented for larger downstream projects. See `docs/agents/domain.md`.
