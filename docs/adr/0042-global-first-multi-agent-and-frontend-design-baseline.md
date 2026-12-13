---
status: accepted
---

# Global-First Multi-Agent & Frontend Design Baseline adopted with Care Map delivery overrides

Care Map (`9GotStory/care-map-platform`) was initialised on 2026-12-09 from a pre-standardization snapshot of `9GotStory/react-cf-d1-starter-template` at commit `38f6549` (ADR-0017, ADR-0036), while Fedora Workstation Handbook v1.3.0 was in effect (ADR-0027). Project-specific governance rules, execution workflow steps, and Claude Code hooks accumulated in `CLAUDE.md`, leaving `AGENTS.md` largely unchanged from the starter template. As a result, Codex CLI and Antigravity missed Care Map's domain authority, `Synthetic Data` and no-deployment guardrails, Split Repository Contract, and workflow pointers; the compaction reminder injected the entire inline workflow; and PR validation existed only as a Claude Code hook.

Meanwhile, the canonical governance baseline evolved across `9GotStory/fedora-handbook` v1.3.1 (`d23232d`) and `9GotStory/react-cf-d1-starter-template` (`bd288a5`, Governance `3dea671` / Spec `#7`, template `ADR-0003`), standardizing 3-Layer Governance Separation, `AGENTS.md` as the cross-agent Layer 2 SSOT, a read-on-demand Layer 3 execution workflow, an impact-driven 3-tier frontend design overlay, and Global-First skill resolution. This ADR adapts template `ADR-0003` selectively into Care Map under `9GotStory/care-map#91` (executed via `#92`–`#96`) while preserving every Care Map domain, privacy, architecture, and delivery guardrail.

## Decision

- **3-Layer Governance Separation with `AGENTS.md` as Layer 2 SSOT:** `AGENTS.md` is Care Map's canonical Layer 2 Project Rules SSOT for Claude Code, Codex CLI, and Antigravity. `CLAUDE.md` is reduced strictly to the single line `@AGENTS.md`. Hard Guardrails lock `CLAUDE.md` against edits and restrict `setup-matt-pocock-skills` updates to `AGENTS.md` and `docs/agents/`.
- **Layer 3 Read-on-Demand Execution Workflow (`docs/agent-workflow.md`) using the Hybrid model (Proportional Discovery + Strict Care Map Delivery):**
  - Discovery and planning scale proportionally across six task types (`New Project`, `New Feature`, `UI Redesign`, `Bug Fix`, `Refactoring`, `Maintenance`) and an impact-driven UI overlay (`None / Tier 1 / Tier 2 / Tier 3`), with a mandatory **PO Design Approval Gate** before Tier 2 or Tier 3 implementation begins.
  - Core workflows rely strictly on skills active across all three agents; agent-optional skills are never assumed.
  - The **Graceful Degradation Contract** requires stating any missing or disabled skill honestly and running the manual equivalent, while explicitly forbidding skipping any Strict Care Map Delivery Gate.
  - An optional, manual host-level Global Skills bootstrap guide pins the verified v1.3.1 upstream commits without bundling `.agents/skills/`, `.claude/skills/`, or `skills-lock.json` into this repository.
- **Advisory-only Global Design Hooks vs. Unified Project Workflow Guards:** Host Global Design Hooks remain advisory aids only and are never duplicated in the repository. Repository-level Project Workflow Guards (`scripts/workflow/`) remain scoped strictly to workflow/PR compliance:
  - One shared fail-closed PR Gate validator (`scripts/workflow/pr-gate.ts`) checks PR body structure (`## Review` with `### Standards` and `### Spec`, plus `## Evidence` / `### UI` with existing untracked `.png` paths on screen changes), target repository (`9GotStory/care-map-platform`), and actual branch diff against the remote baseline on `origin`.
  - Claude Code invokes the shared validator automatically via `.claude/settings.json` (`scripts/workflow/pr-gate-hook.ts`). Codex CLI and Antigravity (with zero vendor-specific project hooks) invoke the identical validator via `node scripts/workflow/pr-gate-cli.ts` as **Mandatory Preflight Validation** before `gh pr create --body-file`. Automatic CI-level PR Gate enforcement is explicitly noted as not yet enabled.
  - The compaction reminder (`scripts/workflow/workflow-reminder-hook.ts`) emits only a concise read-on-demand pointer to `AGENTS.md` and `docs/agent-workflow.md` (never injecting the workflow body) and emits a clear user-facing warning if `docs/agent-workflow.md` is missing.
- **Care Map Preserved Overrides (stricter than the generic starter template baseline):**
  - **Split Repository Contract (ADR-0036):** All Issues, Specs, Sub-Issues, native GitHub `blockedBy` dependencies, and triage labels live strictly in `9GotStory/care-map` (with explicit `--repo 9GotStory/care-map`, Target Repository Safety Rules, zero `.scratch/` local markdown issue fallback, and no automatic remote label creation). Code, branches, and PRs live strictly in `9GotStory/care-map-platform`, which remains disconnected from Cloudflare deployment (ADR-0034, ADR-0036).
  - **Authoritative Committed Design & Product Docs (ADR-0027):** `DESIGN.md`, `PRODUCT.md`, `docs/design/`, `GLOSSARY.md`, and `docs/adr/` are committed canonical authorities (never optional). `.impeccable/` runtime artifacts are ignored consistently across `.gitignore`, `.prettierignore`, and `eslint.config.js`, and blocked from tracked commits by architecture rule `DEC-023`; UI screenshots must display `Synthetic Data` only and remain uncommitted.
  - **Strict Care Map Delivery Gates & Local D1 Runtime Test Seams:** Every ticket and fix-up PR keeps TDD vertical slices, real-D1 Worker HTTP API test seams running strictly via **Local D1 Runtime** (`@cloudflare/vitest-plugin` in-memory migrations, never Remote D1) with allowed and refused cases for `BEH-` rules, Two-Axis `code-review` on every non-Markdown PR, offline `pnpm verify` + `pnpm arch` (ADR-0016), `gitleaks git --redact=100` **plus separate** `Synthetic Data` (ADR-0018) and Artifact Policy (`DEC-023`) verification, at most two concurrent git worktrees with one-at-a-time merges and post-merge `pnpm verify` on `main`, follow-up filing in `9GotStory/care-map` (`needs-triage`), and Thai closing reports with live-recomputed ticket order.
- **Untouched Historical Record and Open Items:** Historical `ADR-0001`–`ADR-0041` and `GLOSSARY.md` are left completely unmodified (no tooling terms added to `GLOSSARY.md`). `OI-06` remains Open in `docs/architecture/open-items.md` as a separate workstation global-tooling item. `OI-55` remains Open until template ADRs `0001` and `0002` are adapted.

## What this amends (by reference only)

Historical ADR files `0001`–`0041` are not edited; the amendments below apply by reference:

- **ADR-0017** is amended by reference: Care Map's agent operating guide is now `AGENTS.md` (aligned with Fedora Handbook v1.3.1 rather than v1.3.0), with `CLAUDE.md` reduced to the single-line `@AGENTS.md` adapter and `docs/agent-workflow.md` holding the Layer 3 execution workflow. Selective reviewed adoption of template updates still holds.
- **ADR-0027** is amended by reference: the frontend design role matrix and workflow align with Fedora Handbook v1.3.1 (impact-driven `None / Tier 1 / Tier 2 / Tier 3` UI overlay, explicit PO Design Approval Gate before Tier 2/3 implementation, and advisory-only Global Design Hooks). Care Map's committed `DESIGN.md`, `PRODUCT.md`, `docs/design/`, WCAG 2.2 AA, and `Synthetic Data` requirements all stand.
- **ADR-0036** is amended by reference: the platform repository's agent configuration is now `AGENTS.md` (Layer 2 SSOT), single-line `CLAUDE.md` (`@AGENTS.md`), `docs/agent-workflow.md` (Layer 3 execution workflow), and `docs/agents/` (Split Repository agent configs). The Split Repository Contract and clean-history rules stand unchanged.

## Considered Options

- **Keep rules duplicated across `CLAUDE.md` and `AGENTS.md`:** Rejected. Duplication guarantees drift between Claude Code, Codex CLI, and Antigravity and breaks SSOT discipline.
- **Adopt the starter template baseline verbatim (including `.scratch/` fallback and relaxed delivery gates):** Rejected. Care Map's Split Repository Contract (ADR-0036), `Synthetic Data` / PDPA rules (ADR-0018), Local D1 Runtime test seams, and `pnpm arch` gates (ADR-0016) are stricter public-health requirements that cannot be relaxed.
- **Add separate vendor-specific project hooks for Codex CLI and Antigravity:** Rejected. Maintaining parallel vendor hook configurations duplicates rules and violates Global-First simplicity; one shared CLI validator (`pr-gate-cli.ts`) enforces identical rules without vendor hook sprawl.
- **Edit historical `ADR-0017`, `ADR-0027`, and `ADR-0036` in place:** Rejected. Amending by reference in `ADR-0042` preserves the audit trail of earlier accepted decisions.

## Consequences

- Claude Code, Codex CLI, and Antigravity load identical Layer 2 project rules from `AGENTS.md` and read `docs/agent-workflow.md` on demand, eliminating multi-agent rule divergence and compaction bloat.
- Codex CLI and Antigravity enforce the exact same PR Gate checks as Claude Code via `node scripts/workflow/pr-gate-cli.ts` before opening any PR; because CI-level automatic PR Gate enforcement is not yet enabled, local preflight execution remains a mandatory operator/agent discipline.
- `pnpm verify` (including `pnpm arch` and `pnpm test:workflow`) remains 100% offline with zero AI agent, Global Skill, network, or Cloudflare credential dependencies.
- `.impeccable/` artifacts are ignored consistently across Git, Prettier, and ESLint while `DEC-023` continues rejecting tracked commits; `OI-06` and `OI-55` stay honestly tracked as Open items.
