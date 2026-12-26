## Summary

- What changed and why?
- Issue: `9GotStory/care-map#<n>`

## Review

_(For every PR that changes more than Markdown.)_

### Standards

No findings. _(Or `- [fixed] ...` / `- [follow-up] ...` lines)_

### Spec

No findings. _(Or `- [fixed] ...` / `- [follow-up] ...` lines)_

## Evidence

- `pnpm verify` passed offline.
- `gitleaks git --redact=100` passed.
- Diff and screenshots read: no real personal data, identifiers or endpoints, and no tool artifacts (ADR-0018).

### UI

_(When `src/client/`, `public/` or `index.html` changes; remove otherwise.)_

- Product Owner's design approval:
- `impeccable` critique:
- `playwright-cli` at desktop and phone widths, screenshots uncommitted:
  - `<desktop.png>`
  - `<phone.png>`

## Merge Danger

- Low / Medium / High, and why. If `migrations/` changed, say how it stays expand-and-contract.
