## Summary

- What changed and why?
- Issue: `9GotStory/care-map#<n>`

## Review

_(Required for every PR changing anything other than Markdown; omit or note Markdown-only exemption otherwise.)_

### Standards

No findings. _(Or replace with `- [fixed] ...` / `- [follow-up] ...` lines)_

### Spec

No findings. _(Or replace with `- [fixed] ...` / `- [follow-up] ...` lines)_

## Evidence

- Offline Verification Gate (`pnpm verify`, including `pnpm arch` and `pnpm test:workflow`) passed locally.
- Secret scan (`gitleaks git --redact=100`) passed.
- Separate `Synthetic Data` (`ADR-0018`) and Artifact Policy (`DEC-023`) diff review confirmed zero real personal data, real identifiers, or tracked `.impeccable/` / screenshot artifacts.

### UI

_(Required when changing `src/client/`, `public/`, or `index.html`; remove this subsection for non-UI PRs.)_

- **PO Design Approval Gate:** Approved (or localized Tier 1 change within existing `DESIGN.md` / `docs/design/` briefs).
- **`impeccable` critique:** Summary of critique against `DESIGN.md` and fixes applied.
- **`playwright-cli` desktop & mobile verification:** Checked against `pnpm dev`; local `Synthetic Data`-only screenshots (uncommitted, never tracked in git):
  - `<local-uncommitted-desktop-screenshot.png>`
  - `<local-uncommitted-mobile-screenshot.png>`

## Merge Danger

- Low / Medium / High — describe any rollback, migration, or cross-module considerations.

## Checklist

- [ ] PR targets `9GotStory/care-map-platform` and references issues as `9GotStory/care-map#<n>`
- [ ] `pnpm verify` passes locally (100% offline Verification Gate, including `pnpm arch` and `pnpm test:workflow`)
- [ ] Shared PR Gate preflight passed (`node scripts/workflow/pr-gate-cli.ts --body-file <path> --repo 9GotStory/care-map-platform --base main --head HEAD`)
- [ ] `gitleaks git --redact=100` passes (no real secrets, tokens, or `.dev.vars` files committed)
- [ ] Separate `Synthetic Data` & Artifact Policy check (`ADR-0018`, `DEC-023`): zero real personal data, real identifiers, or real endpoints in diff or screenshots; `.impeccable/` and Playwright `.png` screenshots remain ignored and uncommitted (distinct from Gitleaks)
- [ ] If `migrations/` changed, migration follows expand-and-contract safety rules
- [ ] Updated docs / `GLOSSARY.md` / ADRs if architecture or domain terms changed
