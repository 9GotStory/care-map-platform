# Execution Workflow & Frontend Design Overlay

Read-on-demand execution playbook for **Care Map** (`9GotStory/care-map-platform`), used across **Claude Code**, **Codex CLI**, and **Antigravity**.

Care Map uses a **Hybrid workflow model** (**Proportional Discovery + Strict Care Map Delivery**):

- **Discovery and planning scale proportionally** to scope, complexity, and risk across six task types and an impact-driven UI overlay (`None / Tier 1 / Tier 2 / Tier 3`).
- **Care Map delivery gates are non-negotiable** across every task size so proportional discovery never degrades public-health data safety, privacy (`ADR-0018`), architectural boundaries (`ADR-0016`), or auditability.

> **Offline invariant:** Developing, testing, building, and passing `pnpm verify` (including `pnpm arch` and `pnpm test:workflow`) require **zero** AI agents, **zero** Global Skills, **zero** Cloudflare credentials or `.dev.vars`, and **zero** network or issue-tracker access.

## 1. Proportional Discovery Matrix (6 Task Types)

Select the lightest **discovery and planning** path justified by impact, complexity, and risk. Core steps rely strictly on skills active across Claude Code, Codex CLI, and Antigravity. **Delivery Gate** in every row refers to all mandatory rules in [Section 3](#3-strict-care-map-delivery-gates-non-negotiable).

| Task Type | Scope / Risk Tier | Recommended Flow (Core Cross-Agent Skills) | Explicit Discovery Shortcuts Permitted |
| --- | --- | --- | --- |
| **New Project** | Greenfield module or major domain initiative | `grill-with-docs` → `domain-modeling` → `to-spec` → `to-tickets` → `tdd` + `implement` → `code-review` → Delivery Gate | Skip `domain-modeling` only when no new domain terms or ADRs emerge |
| **New Feature** | Large / high-risk | `grill-with-docs` → `to-spec` → `to-tickets` → `tdd` + `implement` → `code-review` → Delivery Gate | Combine spec and tickets for moderate single-PR features |
| **New Feature** | Small / low-risk | Pre-agreed test seams → focused `tdd` + `implement` → `code-review` → Delivery Gate | **Explicitly skip grilling, formal spec, and ticket slicing** |
| **UI Redesign** | Single or multi-surface | `grill-with-docs` → optional `to-spec`/`to-tickets` → UI Tier (design proposal → **Mandatory PO Design Approval Gate** → **Implementation**) → `code-review` → Delivery Gate | Skip `to-spec`/`to-tickets` for single-surface redesigns; **never skip PO Design Approval** |
| **Bug Fix** | Localized or systemic | `diagnosing-bugs` (repro, falsifiable hypotheses, root cause) → regression test (`tdd`) → minimal fix → `code-review` → Delivery Gate | **Explicitly skip grilling, formal spec, and ticket slicing**; keep Two-Axis `code-review` on every non-Markdown PR |
| **Refactoring** | Architectural / wide | `codebase-design` → optional expand-and-contract `to-tickets` → behavior-preserving tests (`tdd`) → `code-review` → Delivery Gate | Use `codebase-design` when reshaping module seams or deepening interfaces |
| **Refactoring** | Minor / localized | Behavior-preserving cleanup with tests green → `code-review` → Delivery Gate | **Explicitly skip `codebase-design`**, grilling, specs, and ticket slicing |
| **Maintenance** | Routine chores / docs | Direct scoped execution → (`code-review` for non-Markdown PRs) → Delivery Gate | Skip grilling, specs, tickets, and UI tools unless introducing breaking or architectural change |

## 2. Impact-Driven 3-Tier Frontend Design Overlay

Frontend design rigor is **decoupled from task type**. Select **None / Tier 1 / Tier 2 / Tier 3** strictly by **UI impact, complexity, and risk**—never by task label alone (for example, a backend-only **New Feature** uses **None**, while a visual **Bug Fix** uses **Tier 1**).

| UI Tier | When to Select | Required Frontend Tools & Sequence |
| --- | --- | --- |
| **None** | Backend, Worker, D1, schemas, migrations, scripts, architecture harness, docs, CI, or non-UI tasks | **Skip all frontend design skills completely.** |
| **Tier 1** | Low-impact or localized UI tweak (copy, spacing, state fix, single control within existing patterns) | `impeccable` (scoped craft and critique against `DESIGN.md`) → desktop and mobile real-browser verification with `playwright-cli` against `pnpm dev` → save `Synthetic Data`-only `.png` screenshot evidence locally (**never committed**). |
| **Tier 2** | Moderate-impact UI (new screen, component flow, or multi-state surface) | Read approved `DESIGN.md` and `docs/design/` screen briefs → **Mandatory PO Design Approval Gate** (required for any new UI surface or any deviation beyond approved briefs/tokens) → **Implementation** (test-first implementation and `impeccable` craft/critique) → static audit (`web-design-guidelines`) → desktop and mobile verification with `playwright-cli` against `pnpm dev` → save `Synthetic Data`-only `.png` screenshot evidence locally (**never committed**). |
| **Tier 3** | High-impact UI (greenfield visual direction or major multi-surface redesign) | `frontend-design` (creative direction) → `impeccable` (visual system and Open `DESIGN.md` Spec update proposal; honor committed `PRODUCT.md`) → **Mandatory PO Design Approval Gate** → **Implementation** (test-first implementation and `impeccable` craft/critique) → static audit (`web-design-guidelines`) → full-flow desktop and mobile verification with `playwright-cli` against `pnpm dev` → save `Synthetic Data`-only `.png` screenshot evidence locally (**never committed**). |

## 3. Strict Care Map Delivery Gates (Non-Negotiable)

Every ticket and fix-up PR—regardless of task size or discovery shortcuts—must satisfy all applicable gates below:

1. **Step announcement:** Announce each step and its skill as you enter it (for example: `Start · implement`, `Build · tdd: red, slice 1`, `Review · code-review`, `Ship · pr`).
2. **Pre-agreed test seams and TDD vertical slices:**
   - Before writing any test, state the ticket's title and confirm the test seams with the user.
   - Work in red → green vertical slices, one failing test at a time: write one failing test and observe it fail, write the minimal code to pass it, then move to the next slice. Every behavior change enters through a red test (refusals and user-facing messages included). A test that passes on its first run is named as characterization. Refactoring belongs to review.
3. **Real-D1 Worker HTTP test seams for `BEH-` rules (Local D1 Runtime only):**
   - Whenever a ticket adds or changes a Behaviour rule (`BEH-`), the agreed seams must include the Worker HTTP API against real SQLite D1 running strictly via **Local D1 Runtime** (in-memory D1 migrations under `@cloudflare/vitest-plugin`) with both an allowed and a refused case.
   - Never connect tests or local development to Remote D1 (`ADR-0034`, `ADR-0036`).
4. **Two-Axis `code-review` on every non-Markdown PR:**
   - Before opening any PR that changes anything other than Markdown, run `code-review` against `main` with the **Standards** and **Spec** sub-agents in parallel.
   - Show both reports to the user under `## Standards` and `## Spec`.
   - Fix every finding test-first (`[fixed]`) or list it in the PR body as `[follow-up]` (a clean report states `No findings.`).
5. **UI verification evidence on every screen change (`src/client/`, `public/`, `index.html`):**
   - Complete the selected UI Tier sequence (`impeccable` critique against `DESIGN.md`, static `web-design-guidelines` audit for Tier 2/3, and `playwright-cli` against `pnpm dev` at desktop and mobile widths).
   - Record `### UI` under `## Evidence` in the PR body referencing the `impeccable` critique, the `playwright-cli` check, and the local `.png` screenshot paths.
   - Screenshots must display **`Synthetic Data` only** and must **never be committed** to the repository (`ADR-0018`, `DEC-023`).
6. **Offline Verification Gate:**
   - `pnpm verify` must pass 100% offline with zero Cloudflare credentials and zero `.dev.vars`. It runs `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm test` (client, Local D1 worker, architecture harness, and workflow tests), `pnpm arch`, and `pnpm build`.
7. **Separate Secret Scan vs. `Synthetic Data` and Artifact Policy verification:**
   - Run `gitleaks git --redact=100` to scan for credentials, tokens, and secrets.
   - **Separately** verify **`Synthetic Data` compliance** (`ADR-0018`: inspect the diff and any UI screenshots to confirm zero real personal data, real identifiers, or real endpoint URLs—a clean Gitleaks scan proves absence of detected secrets, **not** absence of personal data) and **Artifact Policy** (`DEC-023`, `.gitignore`, `.prettierignore`, `eslint.config.js`).
8. **PR structure and target repository:**
   - Open PRs only in `9GotStory/care-map-platform` with a Conventional Commit title and a PR body written via the `pr` skill (`## Summary`, `## Evidence`, `## Merge Danger`) plus `## Review` (`### Standards` and `### Spec`, with `- ` lines marked `[fixed]` or `[follow-up]`, or `No findings.`), and `### UI` under `## Evidence` for screen changes. Reference issues as `9GotStory/care-map#<n>`.
   - Write the PR body file first, then open the PR with `gh pr create --body-file <path>` in a command of its own.
   - **Shared PR Gate & Mandatory Preflight Validation:** One shared validator (`scripts/workflow/pr-gate.ts`) enforces three fail-closed checks—PR body (`## Review` and, for screen changes, `## Evidence` / `### UI` with existing **untracked** `.png` paths), target repository (`9GotStory/care-map-platform`), and actual PR base/head diff against the latest remote baseline on `origin`. Claude Code runs it automatically via `.claude/settings.json` (`scripts/workflow/pr-gate-hook.ts`, alongside the Read-on-demand compaction reminder `scripts/workflow/workflow-reminder-hook.ts`). **Codex CLI** and **Antigravity** (with zero vendor-specific hooks) must run Mandatory Preflight Validation via the agent-agnostic CLI before opening a PR:
     ```bash
     node scripts/workflow/pr-gate-cli.ts --body-file <path> [--repo 9GotStory/care-map-platform] [--base main] [--head HEAD]
     ```
     *(CI-level automatic PR Gate enforcement is not yet enabled; this local preflight check is mandatory before `gh pr create --body-file`.)*
9. **Worktree cap, one-at-a-time merges, and post-merge Verification Gate:**
   - Keep parallel work within at most **two git worktrees** (using unique `PORT=<port> pnpm dev` values; each worktree keeps its own `.wrangler/state`).
   - Confirm CI is green, squash-merge **one PR at a time** into `main`, and re-run `pnpm verify` on `main` after merge.
10. **Issue closure, follow-up filing, and Thai closing report:**
    - Post a closing summary and close the completed ticket in `9GotStory/care-map` (`gh issue comment` then `gh issue close`, always passing `--repo 9GotStory/care-map`).
    - File every `[follow-up]` finding as a new issue in `9GotStory/care-map` labelled `needs-triage` linking the merged PR, for the user to `/triage`.
    - Report completion to the user in **Thai**, naming any follow-up issues filed and the next recommended ticket recomputed per [docs/agents/ticket-order.md](./agents/ticket-order.md).

## 4. Cross-Cutting Policies

### PO Design Approval Gate (Mandatory)

Before implementing any **new UI surface**, any **deviation beyond approved `DESIGN.md` tokens or `docs/design/` screen briefs**, or any **major UI redesign**, present the proposed visual direction, layout structure, and `DESIGN.md` changes to the Product Owner and obtain explicit approval first. Implementation begins only after approval.

### Global Design Hooks Are Advisory Only

Host-level Global Design Hooks (such as Impeccable hooks) are **self-correcting advisory aids only**—never a quality gate and never a substitute for `pnpm verify`, `pnpm arch`, or Two-Axis `code-review`. They are distinct from Care Map's repository-level Project Workflow Guards (`scripts/workflow/`), which guard PR/workflow compliance only. Never duplicate Global Design Hooks inside this repository.

### Cross-Agent Skill Compatibility Matrix

Core Care Map workflows rely **only** on skills active across **Claude Code**, **Codex CLI**, and **Antigravity**:

- **Core engineering skills (active on all 3 agents):** `grill-with-docs`, `grilling`, `domain-modeling`, `to-spec`, `to-tickets`, `triage`, `codebase-design`, `tdd`, `implement`, `diagnosing-bugs`, `code-review`, `pr`, `prototype`, `research`, `retro`, `wizard`, `writing-for-agents`, `setup-matt-pocock-skills`.
- **Core frontend design 4-tool matrix (active on all 3 agents):** `impeccable`, `frontend-design`, `web-design-guidelines`, `playwright-cli`.
- **Core developer utilities (active on all 3 agents):** `gh`, `find-docs`.
- **Agent-optional skills (disabled on one or more agents; never assumed by core workflows):** `grill-me`, `improve-codebase-architecture`, `implement-spec`, `wayfinder`, `handoff`, `ask-matt`, `teach`, `to-questionnaire`, `wait-what`, `find-skills`. Use the cross-agent core equivalents (`grill-with-docs`, `codebase-design`, `implement`) in shared workflows.

## 5. Care Map Artifact Policy (`DESIGN.md`, `PRODUCT.md`, `.impeccable/`, Screenshots)

- **Authoritative committed design and product docs:** Unlike an uninitialized starter template, Care Map ships with approved, committed `DESIGN.md` (`ADR-0027`), `PRODUCT.md`, `docs/design/` (information architecture, screen briefs, specimen), `GLOSSARY.md`, and `docs/adr/`. Always read and honor them; never silently overwrite `DESIGN.md`, `PRODUCT.md`, or screen briefs without explicit Product Owner approval, and never fabricate product or design context by guessing.
- **`.impeccable/` runtime artifacts:** Ignored consistently across Git (`.gitignore`), Prettier (`.prettierignore`), and ESLint (`eslint.config.js`), and rejected from tracked commits by architecture rule `DEC-023` (`ADR-0018`). Enabling shared `.impeccable/` configuration in git requires explicit project-level approval.
- **UI screenshot evidence:** Browser screenshots captured via `playwright-cli` must use `Synthetic Data` only and remain uncommitted/ignored (`.playwright-cli/`, `.playwright-mcp/`, or local temporary/scratch paths). Never commit Playwright artifacts (`DEC-023`).
- **Zero bundled skills or skill lockfiles:** Never commit `.agents/skills/`, `.claude/skills/`, or `skills-lock.json` into this repository.

## 6. Graceful Degradation Contract

When running on a workstation where a referenced Global Skill is missing, unavailable, or disabled on the active agent:

1. **State the gap honestly** before proceeding (name the unavailable or disabled skill explicitly).
2. **Never claim or imply** that the missing skill was executed.
3. **Offer and execute the manual equivalent** matching the same discipline (for example: structured clarifying questions instead of `grill-with-docs`, manual red-green vertical slices instead of `tdd`, manual Standards + Spec review instead of `code-review`, or manual accessibility and desktop/mobile browser checks instead of `web-design-guidelines` / `playwright-cli`).
4. **Never skip Strict Care Map Delivery Gates:** Graceful degradation **never** waives any gate in [Section 3](#3-strict-care-map-delivery-gates-non-negotiable)—including TDD vertical slices, Local D1 Runtime Worker HTTP test seams for `BEH-` rules, Two-Axis code review on non-Markdown PRs, uncommitted `Synthetic Data`-only UI screenshot evidence on screen changes, `pnpm verify` + `pnpm arch`, Gitleaks + separate `Synthetic Data` and Artifact Policy checks, or follow-up issue filing.

## 7. Optional Global Skills Bootstrap Guide (Manual, Opt-In)

This guide is **100% optional and manual**. Repository setup never downloads binaries, installs skills, or mutates remote repositories automatically. Install Global Skills only into your **host-level** global skills directory—never inside `9GotStory/care-map-platform`.

### Verified Upstream Sources & Pinned Baseline

Aligned with **Fedora Workstation Handbook v1.3.1 (`d23232d`)** and the canonical starter template **`9GotStory/react-cf-d1-starter-template` (`bd288a5` / Governance `3dea671` / Spec `#7`)**, building on the verified Global Frontend Design Baseline (6 Dec 2026):

| Skill Pack / Tool | Verified Upstream Source | Pinned Version / Commit | Scope |
| --- | --- | --- | --- |
| **Matt Pocock Skills** | `https://github.com/mattpocock/skills` | `bbadaa631c37af594e5a05c9cefacd9956136b18` | Core engineering & productivity skills (`grill-with-docs`, `tdd`, `implement`, `code-review`, etc.) |
| **Impeccable** | `https://github.com/pbakaus/impeccable` | `v4.13.1` (`2c8eadfe116fd49e53ac8bc7e0b90495758335e5`) | Primary frontend design execution, critique, polish, and `DESIGN.md` craft |
| **Frontend Design** | `https://github.com/anthropics/skills` | `c82f95bc9d46711013adb11f692bcd915f559ce0` | Greenfield / Tier 3 creative direction (`skills/frontend-design/SKILL.md`) |
| **Web Design Guidelines** | `https://github.com/vercel-labs/agent-skills` | `5a37a6329fbad3666c3207392a6a7c0110e92efb` | Static web interface & accessibility audit (`skills/web-design-guidelines/SKILL.md`) |
| **Playwright CLI** | `@playwright/cli` (npm) | `0.1.25` | External real-browser DOM, layout, and flow verification |
| **GitHub CLI Skill** | `https://github.com/cli/cli` | `529111a21612ff1e29dc45e567a157df24e0e243` | Structured `gh` CLI patterns (`skills/gh/SKILL.md`) |

### Manual Opt-In Steps (Host Level Only)

1. Install your preferred Global Skills into your machine's host-level skills root (for example `~/.agents/skills/` linked into Claude Code, Codex CLI, and Antigravity configs), pinned to the verified commits/versions above.
2. Install `@playwright/cli@0.1.25` globally if you run Tier 1–3 browser checks against `pnpm dev` (do **not** add `@playwright/test` to this repository's `package.json`).
3. Keep this repository free of bundled `.agents/skills/`, `skills-lock.json`, and duplicate design hooks; agents load project rules from the repository guide while resolving skills from your host-level Global Skills baseline.
