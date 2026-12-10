# Agent Operating Guide

This repository is a vendor-agnostic, multi-agent-ready starter template for React (Vite) + TypeScript + Tailwind CSS v4 + shadcn/ui + TanStack Query on Cloudflare Workers + D1.

Read `GLOSSARY.md`, `CODING_STANDARDS.md`, and `docs/adr/` before making architectural changes.

## Repository Map

- `src/client/` — React SPA (React Router v8 Library mode, TanStack Query, shadcn/ui under `components/ui/`, Hono RPC client in `lib/api.ts`).
- `src/worker/` — Cloudflare Worker (Hono API under `/api/*`, parameterized Raw SQL repositories under `repositories/`).
- `src/shared/` — Runtime-agnostic Zod schemas and shared types (no React, DOM, or Worker imports).
- `migrations/` — Native Wrangler D1 SQL migrations (`0001_*.sql`).
- `scripts/workflow/` — Claude Code hooks that hold the skills workflow in `CLAUDE.md`: the PR gate and the reminder after a compaction, wired in `.claude/settings.json`.
- `scripts/architecture/` — Architecture fitness-function harness (ADR-0016): `pnpm arch`, rules under `rules/`, exceptions only in `docs/architecture/exception-registry.json`.
- `docs/adr/` — Care Map Architecture Decision Records (canonical).
- `docs/template/` — The starter template's own ADRs, glossary and deployment guide, kept for reference only.

## Verification Gate (Required)

Run the offline Verification Gate before reporting any task complete:

```bash
pnpm verify
```

`pnpm verify` runs:

1. `pnpm typecheck` (`tsconfig.client.json`, `tsconfig.worker.json`, `tsconfig.node.json`)
2. `pnpm lint` (ESLint Flat Config)
3. `pnpm format:check` (Prettier)
4. `pnpm test` (Vitest client/shared + `@cloudflare/vitest-plugin` with in-memory D1 migrations + the architecture harness tests + the workflow hook tests)
5. `pnpm arch` (every enforced architecture rule against the repository; see `docs/architecture/rule-catalog.md`)
6. `pnpm build` (Vite production bundle)

All checks must pass **100% offline** with zero Cloudflare credentials or `.dev.vars`.

## Multi-Agent & Worktree Safety

- **Local D1 state** lives in `.wrangler/state` inside each git worktree, so parallel agents do not collide on database state.
- **Dev server ports**: set `PORT=<unique-port> pnpm dev` when running multiple dev servers across worktrees.
- **Zero-codegen boundaries**: keep React Router in Library mode and Hono RPC (`hc<AppType>`) codegen-free to avoid generated-file merge conflicts.
- **Browser UI checks**: use external `playwright-cli` against `pnpm dev` when visual/DOM verification is needed; do not add `@playwright/test` to `package.json` unless explicitly requested.

## Database & Deployment Rules

- **Raw SQL only**: do not introduce an ORM without an approved ADR superseding `docs/template/adr/0002-raw-sql-wrangler-migrations.md`.
- **Expand-and-contract migrations**: keep D1 migrations backward-compatible (add columns/tables first, drop in a later release) so Staging/Production deploys remain safe.
- **Never touch remote environments**: never run `--remote` D1 commands, `wrangler deploy`, or commit `.dev.vars` / secrets unless explicitly instructed by the user.
- **Type sync**: run `pnpm cf-typegen` after modifying bindings or vars in `wrangler.jsonc`.
