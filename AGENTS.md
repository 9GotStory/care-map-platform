# Agent Operating Guide (Care Map Platform)

Canonical Layer 2 Project Rules (SSOT) for **Care Map** (`9GotStory/care-map-platform`), the Incident Map (`ADR-0046`) of สำนักงานสาธารณสุขอำเภอสอง, built on React (Vite) + TypeScript + Tailwind CSS v4 + shadcn/ui + TanStack Query on Cloudflare Workers + D1. Loaded by **Claude Code** (via `@AGENTS.md` in `CLAUDE.md`), **Codex CLI**, and **Antigravity**.

This repository started on 2026-12-09 with a clean history from the starter template snapshot `38f6549` (`ADR-0036`) and adopted the Global-First Multi-Agent & Frontend Design Baseline (`ADR-0042`). Legacy source and document history stay in `9GotStory/care-map`.

## Authority Hierarchy

1. **Canonical Care Map authorities govern:** `GLOSSARY.md`, `docs/adr/` (`ADR-0001` onwards), `DESIGN.md`, `PRODUCT.md`, and `docs/design/` are authoritative.
2. **Template reference is non-authoritative:** `docs/template/` holds the starter template's historical ADRs, glossary, and deployment guide for reference only. Whenever `docs/template/` or template-inherited prose disagrees with Care Map's canonical documents, Care Map's documents govern.
3. **Archive is non-authoritative:** `docs/archive/` holds the ADRs, glossary, product record and screen briefs of the product as designed before `ADR-0046` (2026-12-25), for reference only. Code built before then still follows them until `OI-76` decides what is kept; build nothing new from them.

## Quick Routing (Read on Demand)

Load detailed Layer 3 playbooks and references only when the matching branch applies:

- **Starting, building, reviewing, or shipping any task:** read `docs/agent-workflow.md` for the 6-task Proportional Discovery Matrix, impact-driven UI Tier overlay (`None / Tier 1 / Tier 2 / Tier 3`), mandatory PO Design Approval Gate, Strict Care Map Delivery Gates, Cross-Agent Skill Matrix, Graceful Degradation Contract, and manual opt-in Global Skills bootstrap guide.
- **Changing domain logic, data models, or architecture:** read `GLOSSARY.md`, the relevant ADRs in `docs/adr/`, and `CODING_STANDARDS.md`.
- **Touching UI (`src/client/`, `public/`, `index.html`):** read `DESIGN.md`, `PRODUCT.md`, and `docs/design/` before proposing or implementing changes.

## Hard Guardrails

- **SSOT lock (`CLAUDE.md` is a one-line adapter):** Keep all Layer 2 project rules in `AGENTS.md`. `CLAUDE.md` must stay strictly the single line `@AGENTS.md` — never add rules, workflow steps, or notes to `CLAUDE.md`.
- **Setup-skill target restriction:** When running `setup-matt-pocock-skills` or any agent setup skill, write project configuration pointers strictly to `AGENTS.md` and `docs/agents/`; never modify `CLAUDE.md`.
- **Global-First & zero bundled skills:** Resolve skills from host-level Global Skills. Never commit `.agents/skills/`, `.claude/skills/`, `skills-lock.json`, or duplicate project-level design hooks. Host Global Design Hooks are advisory only; `scripts/workflow/` contains repository-level Project Workflow Guards only.
- **`Synthetic Data`, PDPA & no-deployment guardrails (`ADR-0018`, `ADR-0034`, `ADR-0036`):**
  - Use **`Synthetic Data` only** — zero real personal data, real identifiers, real endpoint URLs, or secrets in any file, test, fixture, commit, log, or UI screenshot.
  - Keep `.impeccable/` runtime artifacts and `playwright-cli` UI screenshots ignored and uncommitted (`DEC-023`).
  - This repository is disconnected from Cloudflare deployment: never run `wrangler deploy`, `--remote` D1 commands, or add deployment workflows.
- **Runtime & zero-codegen boundaries:** Keep `src/client/`, `src/worker/`, and `src/shared/` strictly separated (no Worker runtime imports from `src/client/`, enforced by `DEP-008`; keep `type { AppType }` imports from `src/worker/app.ts` in `src/client/lib/api.ts` per `CODING_STANDARDS.md`), React Router in Library mode, and Hono RPC (`hc<AppType>`) codegen-free.
- **Split Repository Contract (`ADR-0036`) & identical cross-agent PR / Ship contract:**
  - **Issues, Specs, Sub-Issues, Blocking Dependencies, Labels:** `9GotStory/care-map` only (always pass `--repo 9GotStory/care-map`; never file issues or create labels in `9GotStory/care-map-platform`, upstream starter templates, or `mattpocock/skills`; no `.scratch/` local issue fallback).
  - **Code, Branches, Pull Requests:** `9GotStory/care-map-platform` only; reference issues as `9GotStory/care-map#<n>`.
  - **Strict Care Map Delivery Gates apply identically across Claude Code, Codex CLI, and Antigravity** (detailed in `docs/agent-workflow.md`): pre-agreed test seams and TDD vertical slices; real-D1 Worker HTTP API test seams via **Local D1 Runtime only** (never Remote D1) for `BEH-` rules; Two-Axis `code-review` (`### Standards` + `### Spec`) on every non-Markdown PR; desktop/mobile `playwright-cli` + `impeccable` `### UI` evidence with uncommitted `Synthetic Data`-only `.png` screenshots on screen changes; offline `pnpm verify`; `gitleaks git --redact=100` **plus separate** `Synthetic Data` and Artifact Policy verification; follow-up issue filing in `9GotStory/care-map` (`needs-triage`); and Thai closing report.
  - **Shared PR Gate & Mandatory Preflight Validation:** Write the PR body to a file first, then open the PR with `gh pr create --body-file <path>` in its own command. Claude Code runs the shared PR Gate automatically via `.claude/settings.json` (`scripts/workflow/pr-gate-hook.ts`). **Codex CLI** and **Antigravity** (with zero vendor-specific project hooks) **must** execute the identical shared validator CLI as Mandatory Preflight Validation before `gh pr create --body-file`:

    ```bash
    node scripts/workflow/pr-gate-cli.ts --body-file <path> --repo 9GotStory/care-map-platform --base main --head HEAD
    ```

    _(Automatic CI-level PR Gate enforcement is not yet enabled on `9GotStory/care-map-platform`; this local preflight check is mandatory before opening any PR.)_

## Repository Map

- `src/client/` — React SPA (React Router v8 Library mode, TanStack Query, shadcn/ui under `components/ui/`, Hono RPC client in `lib/api.ts`).
- `src/worker/` — Cloudflare Worker (Hono API under `/api/*`, parameterized Raw SQL repositories under `repositories/`).
- `src/shared/` — Runtime-agnostic Zod schemas and shared domain types (no React, DOM, or Worker imports).
- `migrations/` — Native Wrangler D1 SQL migrations (`0001_*.sql`).
- `scripts/workflow/` — Project Workflow Guards: shared PR Gate validator (`pr-gate.ts`) used by Claude Code's PreToolUse hook (`pr-gate-hook.ts`) and the agent-agnostic CLI (`pr-gate-cli.ts`), plus the read-on-demand compaction reminder (`workflow-reminder-hook.ts`), wired in `.claude/settings.json`.
- `scripts/architecture/` — Architecture fitness-function harness (`ADR-0016`): `pnpm arch`, rules under `rules/`, exceptions only in `docs/architecture/exception-registry.json`.
- `docs/agent-workflow.md` — Read-on-demand Layer 3 execution workflow and 3-tier frontend design overlay.
- `docs/agents/` — Split Repository agent configs (`issue-tracker.md`, `ticket-order.md`, `triage-labels.md`, `domain.md`).
- `docs/adr/` & `docs/architecture/` — Canonical Care Map ADRs, decision index, rule catalog, exception registry, and open items register.
- `DESIGN.md`, `PRODUCT.md`, `docs/design/` — Canonical Care Map design system (`ADR-0027`), product framing, and specimen.
- `docs/template/` — Starter template historical ADRs, glossary, and deployment guide (reference only).
- `docs/archive/` — Documents of the product before `ADR-0046`: set-aside ADRs, the earlier glossary, product record, information architecture and screen briefs (reference only).

## Verification Gate (Required)

Run the offline Verification Gate before reporting any task complete:

```bash
pnpm verify
```

`pnpm verify` runs:

1. `pnpm typecheck` (`tsconfig.client.json`, `tsconfig.worker.json`, `tsconfig.node.json`)
2. `pnpm lint` (ESLint Flat Config)
3. `pnpm format:check` (Prettier)
4. `pnpm test` (`pnpm test:client`, `pnpm test:worker` via `@cloudflare/vitest-plugin` with Local D1 Runtime in-memory migrations, `pnpm test:arch`, and `pnpm test:workflow`)
5. `pnpm arch` (every enforced architecture rule against the repository; see `docs/architecture/rule-catalog.md`)
6. `pnpm build` (Vite production bundle)

All checks must pass **100% offline** with zero Cloudflare credentials, zero `.dev.vars`, zero AI agents, and zero Global Skills.

## Multi-Agent & Worktree Safety

- **Worktree cap:** Keep parallel work to **at most two git worktrees** (one on the critical path, one off-path from the same wave).
- **Isolated local state & ports:** Local D1 state lives in `.wrangler/state` per git worktree. Set `PORT=<unique-port> pnpm dev` when running concurrent dev servers across worktrees.
- **One-at-a-time merges:** Confirm CI is green, squash-merge **one PR at a time** into `main`, and re-run `pnpm verify` on `main` after each merge (`ADR-0028`).
- **Browser UI checks:** Use external `playwright-cli` against `pnpm dev` at desktop and mobile widths; never add `@playwright/test` to `package.json` unless explicitly requested, and never commit screenshots (`DEC-023`).

## Database & Deployment Rules

- **Raw SQL only:** Bind all dynamic values with `.bind(...)`; never introduce an ORM without an accepted ADR superseding `docs/template/adr/0002-raw-sql-wrangler-migrations.md`.
- **Expand-and-contract migrations:** Keep D1 migrations additive and backward-compatible across deployments; never edit an already-applied migration.
- **No remote commands or deployments:** Never run `--remote` D1 commands, `wrangler deploy`, or commit `.dev.vars` / secrets (`ADR-0034`, `ADR-0036`).
- **Type sync:** Run `pnpm cf-typegen` after modifying bindings or vars in `wrangler.jsonc`.

## Agent skills

- **Issue tracker:** Split Repository Contract (`9GotStory/care-map` for Issues/Labels via explicit `--repo`, `9GotStory/care-map-platform` for PRs) and Target Repository Safety Rules. See `docs/agents/issue-tracker.md`.
- **Ticket order:** Wave rules and live-recomputed snapshot from GitHub native `blockedBy` edges in `9GotStory/care-map`. See `docs/agents/ticket-order.md`.
- **Triage labels:** Five-role vocabulary (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`) and remote label safety. See `docs/agents/triage-labels.md`.
- **Domain docs:** Single-context canonical docs (`GLOSSARY.md`, `docs/adr/`, `DESIGN.md`) and conflict-flagging rules. See `docs/agents/domain.md`.
