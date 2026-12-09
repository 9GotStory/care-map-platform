---
status: accepted
---

# The starter template is adopted as a pinned snapshot inside the existing repository

**Amended by ADR-0036 (2026-12-09):** the template is adopted in a new repository with a clean history, not on a branch of this one, because real personal data was found in this repository's history (OI-01). The text below records the original decision.

**Not started.** Template adoption needs the Provisional Architecture Sign-off (ADR-0034) and, separately, the closure of the git-history privacy review (ADR-0018, result pending).

`react-cf-d1-starter-template` is a GitHub template: using it creates a fresh history, and it has no mechanism for syncing later changes. We keep the existing `care-map` repository and its history, and bring the template in by selective snapshot adoption at a pinned commit, on a long-lived `replatform` branch that stays apart from `main` until cutover. We do not create a new repository and we do not merge with `--allow-unrelated-histories`. The long-lived branch is an exception to trunk-based development for this replatforming only.

- Template repository: `9GotStory/react-cf-d1-starter-template`
- Pinned commit: `38f65498d384f5124069a432a0ec69b48ff53884` (2026-12-02)
- Licence: MIT
- Date adopted: 2026-12-09, as the first commit of `9GotStory/care-map-platform` (ADR-0036). Changed from the snapshot:
  - left out: `.agents/` and `skills-lock.json`, and the deployment workflows `deploy-staging.yml` and `deploy-production.yml`;
  - moved to `docs/template/`: the template's ADRs, glossary and deployment guide;
  - replaced by Care Map's: `CLAUDE.md`, `GLOSSARY.md` and `docs/`;
  - added to `.gitignore`: the agent and design tool artifact folders.

  Then removed in ticket #5: the sample `items` feature (table, seed, routes, queries, schema, screens) and the deployment preflight script.

## Considered Options

- **A new repository from the template, archiving care-map:** Rejected because it drops the history, issue labels and documentation of this repository.
- **Merge the template in as an unrelated history, to allow later `git merge` of template updates:** Rejected. The benefit shrinks as `src/` is restructured into modules, and updates should be reviewed and chosen, not merged.

## Consequences

Repository

- `main` and the legacy production system must not be affected. The Cloudflare Pages Git integration is checked, and preview deployment of the new branch prevented, before the branch is first pushed.

Adoption

- Legacy source moves to `legacy/` as a read-only business reference. `legacy/` is not part of the new system's build, runtime, deployment or active dependency graph.
- Care Map's `GLOSSARY.md` and ADRs are the canonical documentation. Template ADRs that still apply are adapted into Care Map ADRs with a reference to their origin.
- The template's `.agents/skills`, and any skill duplicating a globally installed one, is not brought in. `AGENTS.md` is kept consistent with Fedora Handbook v1.3.0.
- Future template updates are adopted selectively, through review and verification, never merged automatically.

Verification

- The template baseline is checked with `pnpm verify` before adoption, and the result is checked again after adoption and before any domain implementation.
- The 22 legacy capabilities are kept as a Legacy Feature Parity Checklist.
- The starter template is not assumed to provide the security or architecture controls that Care Map's ADRs require.

Privacy and git history

- Preserving git history does not outrank the safety of patient data.
- No history rewrite, force push, or publication of a suspect snapshot happens without approval.
- `.impeccable/`, `.playwright-cli/` and `.playwright-mcp/` are covered by the ignore policy.
