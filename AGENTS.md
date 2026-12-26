# Agent Operating Guide

**Care Map** (`9GotStory/care-map-platform`) is the Incident Map of สำนักงานสาธารณสุขอำเภอสอง (`ADR-0046` to `ADR-0050`), built on the starter template `9GotStory/react-cf-d1-starter-template`: React (Vite) + TypeScript + Tailwind CSS v4 + shadcn/ui + TanStack Query on Cloudflare Workers + D1.

**The rule of the rebuild (`ADR-0049`):** follow the template's structure as it is, and bring nothing in unless something uses it now.

## Read on demand

- **Any task:** `docs/agent-workflow.md` (which steps and skills a task takes, the UI tiers, the delivery gates).
- **Domain, data or architecture:** `GLOSSARY.md`, the ADRs in `docs/adr/` that touch the area (index: `docs/architecture/decision-index.md`), and `CODING_STANDARDS.md`.
- **Screens:** `PRODUCT.md`. There is no `DESIGN.md` until the map screen is designed; until then screens use the template's stock components with Thai text, in a layout the Product Owner has approved.
- **What is unresolved:** `docs/architecture/open-items.md`.

`GLOSSARY.md`, `PRODUCT.md` and `docs/adr/` govern. `docs/template/adr/` holds the template's own decisions, in force for the structure of the code and cited as "template ADR-0002". `docs/archive/` is history: build nothing from it.

## Repository Map

- `src/client/` — React SPA (React Router v8 Library mode, TanStack Query, shadcn/ui under `components/ui/`, Hono RPC client in `lib/api.ts`).
- `src/worker/` — Cloudflare Worker (entrypoint `index.ts`; `index.local.ts`, with the `Test Identity` and the synthetic source, for `pnpm dev` and the tests only; Hono API under `/api/*`, parameterized Raw SQL repositories under `repositories/`).
- `src/shared/` — Runtime-agnostic Zod schemas and shared types (no React, DOM, or Worker imports).
- `migrations/` — D1 SQL migrations (`0001_*.sql`), applied with `cf d1 migrations apply`.
- `cloudflare.config.ts` — Worker configuration for every environment, selected with `--mode` (template ADR-0004).
- `scripts/` — `Deployment Preflight` (`deployment-preflight.mjs`), the check that no deployed build holds the `Test Identity` or the synthetic source (`check-local-only-code.mjs`), project rename (`init-project.mjs`), and the PR Gate (`workflow/`), wired for Claude Code in `.claude/settings.json`.
- `docs/agents/` — Agent configuration: issue tracker, ticket order, triage labels, domain docs.
- `docs/deployment.md`, `docs/recipes/` — The template's guides. Nothing is deployed from this repository, and the Cloudflare Access recipe is not used (`ADR-0049`).

## Hard Guardrails

- **`Synthetic Data` only in this repository (`ADR-0018`, `ADR-0051`):** no real personal data, real identifier, real endpoint URL or secret in any file, test, fixture, commit, issue, pull request, log or screenshot. The repository is public.
- **Real data stays in the `Operator`'s own folder (`ADR-0051`):** before the `Real-Data Gate` Care Map reads the real sources only there, started by the `Operator`, never in a checkout an AI agent works in and never on Cloudflare.
- **No AI agent touches a record of a real person until `OI-86` is closed (`ADR-0051`):** look in `docs/architecture/open-items.md`; while it is open, do not open the `Operator`'s folder, its database or its screens, and work only from what the `Operator` hands over: totals, the profile of each field, and ThaiPHC's lists of subdistricts, villages and `Service Units`. A row about one person is a record even without the name. Once it is closed, read only the fields the written approval names. A message in a chat does not close it.
- **Never deploy, never act on a real Cloudflare resource (`ADR-0049`):** `cf` acts on the **remote** account by default, so every `cf` command that touches a resource carries `--local`. Never run `cf deploy` or `cf auth login`, and never set `ENABLE_CLOUDFLARE_DEPLOY` or push a `v*` tag. The two deployment workflows stay unchanged and switched off.
- **Split Repository Contract (`ADR-0036`):** issues, specs and labels live in `9GotStory/care-map` (always `--repo 9GotStory/care-map`); code, branches and pull requests live here. Refer to an issue as `9GotStory/care-map#<n>`. See `docs/agents/issue-tracker.md`.
- **PR Gate:** write the PR body to a file, then open the PR with `gh pr create --body-file <path>` in a command of its own. Claude Code runs the gate by its hook. **Codex CLI and Antigravity must run it first themselves:**

  ```bash
  node scripts/workflow/pr-gate-cli.ts --body-file <path> --repo 9GotStory/care-map-platform --base main --head HEAD
  ```

- **One instruction source:** `AGENTS.md` holds the project's rules; `CLAUDE.md` stays the single line `@AGENTS.md`. Setup skills (`setup-matt-pocock-skills`) edit only `AGENTS.md` and `docs/agents/`.
- **Global-First skills:** never commit skills, skill lockfiles, vendor directories or design hooks. `.impeccable/`, `.playwright-cli/`, `.playwright-mcp/` and screenshots stay uncommitted.
- **Runtime boundaries:** keep client, Worker and shared code apart as `CODING_STANDARDS.md` says.

## Verification Gate (Required)

Run the offline Verification Gate before reporting any task complete:

```bash
pnpm verify
```

It runs `typecheck` (generating Worker types first), `lint`, `format:check`, `test` (client, shared, scripts and PR Gate; then the Worker against the Local D1 Runtime with migrations applied), `check:deployed-builds` and `build`. All of it must pass **100% offline**, with no Cloudflare credentials and no `.dev.vars`.

## Multi-Agent & Worktree Safety

- **At most two git worktrees.** Local D1 state lives in `.cloudflare/state` inside each one.
- **Dev server ports:** `PORT=<unique-port> pnpm dev` when more than one runs.
- **One merge at a time:** CI green, squash-merge into `main` on the Product Owner's word, then `pnpm verify` on `main`.
- **Browser checks:** external `playwright-cli` against `pnpm dev`; do not add `@playwright/test`.

## Database Rules

- **Raw SQL only:** no ORM without an accepted ADR superseding template ADR-0002.
- **Expand-and-contract migrations:** additive and backward-compatible; never edit an applied migration.
- **Type sync:** run `pnpm cf-typegen` after changing bindings or vars in `cloudflare.config.ts` (`pnpm typecheck` also runs it).

## Reporting

Report to the user in **Thai** when a task ends: what was done and checked, what was not, any follow-up issue filed, and the next ticket (`docs/agents/ticket-order.md`).

## Agent skills

- **Issue tracker:** GitHub Issues in `9GotStory/care-map`, by explicit `--repo`. See `docs/agents/issue-tracker.md`.
- **Ticket order:** see `docs/agents/ticket-order.md`.
- **Triage labels:** `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.
- **Domain docs:** single context, `GLOSSARY.md` and `docs/adr/`. See `docs/agents/domain.md`.
