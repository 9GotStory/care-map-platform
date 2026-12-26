# Execution Workflow

Read-on-demand playbook for **Claude Code**, **Codex CLI** and **Antigravity**. Plan as lightly as the task allows; the delivery gates in section 3 hold for every task.

> Developing, testing, building and passing `pnpm verify` need no AI agent, no Global Skill, no Cloudflare credential and no network.

## 1. Which steps a task takes

Pick the lightest path that fits the impact, complexity and risk. **Gates** means section 3.

| Task type | Scope / risk | Steps | May be skipped |
| --- | --- | --- | --- |
| **New Project** | A new product or major initiative | `grill-with-docs` → `domain-modeling` → `to-spec` → `to-tickets` → `implement` + `tdd` → `code-review` → Gates | `domain-modeling`, when no new term or ADR emerges |
| **New Feature** | Large / high-risk | `grill-with-docs` → `to-spec` → `to-tickets` → `implement` + `tdd` → `code-review` → Gates | Spec and tickets may be one for a single-PR feature |
| **New Feature** | Small / low-risk | `implement` + `tdd` → `code-review` → Gates | Grilling, spec, tickets |
| **UI Redesign** | One or more surfaces | `grill-with-docs` → **Product Owner's design approval** → UI tier → `code-review` → Gates | Spec and tickets for one surface; never the approval |
| **Bug Fix** | Any | `diagnosing-bugs` → regression test (`tdd`) → smallest fix → `code-review` → Gates | Grilling, spec, tickets |
| **Refactoring** | Wide | `codebase-design` → tests that hold the behaviour → `code-review` → Gates | |
| **Refactoring** | Minor | Clean up with the tests green → `code-review` → Gates | `codebase-design`, grilling, spec, tickets |
| **Maintenance** | Chores / docs | Do it → `code-review` unless only Markdown changes → Gates | Everything else |

`grill-with-docs`, `to-spec`, `to-tickets`, `implement` and `triage` are typed by the user. When the next step is one of them, stop and name it; do not do its work by hand.

## 2. UI tiers

Chosen by the impact on screens, never by the task's label.

| UI tier | When | Tools and order |
| --- | --- | --- |
| **None** | No screen changes | No frontend design skill |
| **Tier 1** | A local change (copy, spacing, one control) | `impeccable` → `playwright-cli` at desktop and phone widths |
| **Tier 2** | A new screen or flow | **Product Owner's design approval** → build with `impeccable` → `web-design-guidelines` → `playwright-cli` at desktop and phone widths |
| **Tier 3** | A new visual direction, as when `DESIGN.md` is written for the map screen | `frontend-design` → `impeccable` (with `PRODUCT.md`) → **Product Owner's design approval** → build → `web-design-guidelines` → `playwright-cli` over the full flow |

**The Product Owner's design approval is mandatory** before any new screen or major redesign: show the layout and the visual direction first, and build after the answer. Host-level design hooks are advice, never a gate.

## 3. Delivery gates

1. **Announce each step** and its skill as it begins (`Start · implement`, `Build · tdd`, `Review · code-review`, `Ship · pr`).
2. **Test first, at agreed seams.** State the ticket's title. The seams are those of the Spec (`9GotStory/care-map#352`, repeated in `CODING_STANDARDS.md`); agree any other with the user before writing a test. One failing test, the least code that passes it, then the next.
3. **Local D1 Runtime only.** Rules are proven through the Worker's HTTP API against it, never against a remote database.
4. **`code-review` on every PR that changes more than Markdown,** against `main`, with the Standards and Spec reviews in parallel. Show both to the user. Fix each finding (`[fixed]`) or list it (`[follow-up]`).
5. **Browser evidence on every screen change** (`src/client/`, `public/`, `index.html`): the UI tier's sequence, and `### UI` under `## Evidence` in the PR body with the `impeccable` critique, the `playwright-cli` check and the paths of local `.png` screenshots. Screenshots show `Synthetic Data` only and are never committed.
6. **`pnpm verify` passes offline.**
7. **Secrets and personal data are two checks.** Run `gitleaks git --redact=100`. Then read the diff and the screenshots for real personal data, real identifiers, real endpoints and tool artifacts: a clean scan does not prove their absence.
8. **The PR** goes to `9GotStory/care-map-platform` with a Conventional Commit title and a body written with the `pr` skill: `## Summary`, `## Review` (`### Standards` and `### Spec`, each finding marked, or `No findings.`), `## Evidence`, `## Merge Danger`. Write the body file first; the PR Gate checks it (`AGENTS.md`). Never put "closes", "fixes" or "resolves" before an issue that should stay open: it closes on merge, across repositories.
9. **Merge on the Product Owner's word,** one PR at a time: CI green, squash into `main`, then `pnpm verify` on `main`.
10. **Close out.** Comment on the ticket and close it in `9GotStory/care-map`; file each `[follow-up]` there as `needs-triage`; update `docs/agents/ticket-order.md`; report in **Thai** and name the next ticket. The next ticket starts in a new session.

## 4. Skills

Skills come from the host (template ADR-0003), never from this repository.

- **On all three agents:** `grill-with-docs`, `grilling`, `domain-modeling`, `to-spec`, `to-tickets`, `triage`, `codebase-design`, `tdd`, `implement`, `diagnosing-bugs`, `code-review`, `pr`, `prototype`, `research`, `writing-for-agents`; `impeccable`, `frontend-design`, `web-design-guidelines`, `playwright-cli`; `gh`, `find-docs`.
- **A skill is missing or switched off:** say so, never claim it ran, and do the same work by hand (questions instead of `grill-with-docs`, a Standards and Spec review instead of `code-review`). No gate is waived.
- **Setting up a machine** is optional and by hand: the template's [workflow document](https://github.com/9GotStory/react-cf-d1-starter-template/blob/f6c5b6e93a25136faf8510c4a7af3b255db2db89/docs/agent-workflow.md) lists the sources and pinned versions.
