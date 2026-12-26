# Global-First Multi-Agent and Frontend Design Baseline

Status: accepted

We keep agent skills global on the developer workstation rather than bundling repository skills, lockfiles, `ui-ux-pro-max`, project-level design hooks, or vendor directories inside the `Base Template`. Project rules live in one canonical `AGENTS.md` (with `CLAUDE.md` restricted to a single-line `@AGENTS.md` import), proportional execution playbooks live in read-on-demand `docs/agent-workflow.md`, Matt Pocock repository metadata lives under `docs/agents/`, and `.impeccable/` runtime artifacts are ignored consistently across Git, ESLint, and Prettier—while preserving ADR-0001, ADR-0002, and the 100% offline `Verification Gate`.

## Considered Options

- **Global-First Governance Pack (Selected):** Zero local skill shadowing or version drift across Claude Code, Codex CLI, and Antigravity; clean separation between host-level Global Rules, concise Project Rules (`AGENTS.md`), and read-on-demand workflow guidance (`docs/agent-workflow.md`); zero AI or network dependencies for standard offline engineering; cleanly portable to sibling starter templates such as `react-gas-starter-template`.
- **Bundled Repository Skills + Lockfile + `ui-ux-pro-max`:** Guarantees identical local files on checkout, but shadows newer Global Skills on Codex CLI and Antigravity, creates asymmetric behavior against Claude Code, conflicts with the 4-tool frontend design baseline (`impeccable`, `frontend-design`, `web-design-guidelines`, `playwright-cli`), and bloats the repository with tens of thousands of lines of vendored skill assets.
- **Custom Multi-Agent Sync Scripts & Per-Vendor Config Files:** Keeps multiple vendor instruction files synchronized via local scripts or hooks, but adds maintenance overhead, diverges from single-source simplicity, and duplicates host-level Global Design Hooks.

## Consequences

- Machines without Global Skills remain fully capable of developing, testing, building, and passing `pnpm verify` offline; AI agents running on those machines follow the Graceful Degradation contract and manual opt-in bootstrap guide in `docs/agent-workflow.md`.
- `CLAUDE.md` must remain strictly a single-line `@AGENTS.md` import; repository setup updates (`setup-matt-pocock-skills`) must edit only `AGENTS.md`.
- The `Base Template` ships without placeholder `PRODUCT.md` or `DESIGN.md` files; downstream `Connected Project` repos commit a project-level `DESIGN.md` (Open `DESIGN.md` Spec) when deliberate UI design begins and keep `.impeccable/` ignored unless Live Mode or shared config is explicitly approved.
- ADR-0001 (Single Worker with Static Assets) and ADR-0002 (Raw SQL with Native Wrangler D1 Migrations) remain completely intact and unaffected.
