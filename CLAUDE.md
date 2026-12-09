@AGENTS.md

## Care Map

This repository is the new Care Map platform for สำนักงานสาธารณสุขอำเภอสอง. It started on 2026-12-09 from the starter template at commit `38f6549` and the project's documents, with a clean history (ADR-0036). The legacy system and the history of these documents stay in `9GotStory/care-map`.

- `GLOSSARY.md`, `docs/adr/` and `DESIGN.md` are canonical. Where `AGENTS.md`, `CODING_STANDARDS.md` or anything under `docs/template/` (the template's own ADRs, glossary and deployment guide, kept for reference) disagree with them, the Care Map documents govern.
- Synthetic Data only (ADR-0018). No real personal data, endpoint URL or secret in any file, test, fixture, commit or log.
- This repository is not connected to any deployment (ADR-0036, ADR-0034). Never run `wrangler deploy`, `--remote` commands, or add deployment workflows.

## Workflow

Every ticket follows the Matt Pocock skills workflow, and so does fix-up work after a review:

1. **Start:** a ticket starts when the user types `/implement <ticket>`. So do `/grill-with-docs`, `/to-spec`, `/to-tickets`, `/triage` and `/impeccable shape`: each is the user's to type.
2. **Build:** load `tdd` and work in vertical slices, red before green: one failing test, then the least code that passes it, then the next test. Refactoring belongs to review.
3. **Review:** before opening a PR that changes code, run `code-review` against `main` (the Standards and Spec sub-agents in parallel). Fix each finding test-first, or list it in the PR body as a follow-up.
4. **Ship:**
   - The Verification Gate and Gitleaks (`--redact=100`) pass.
   - The PR has a Conventional Commit title and a body from the `pr` skill.
   - CI is green.
   - Squash-merge, close the ticket in `9GotStory/care-map`, and report to the user in Thai.

## Agent skills

### Issue tracker

Issues live in GitHub Issues for `9GotStory/care-map`, not this repository (via the `gh` CLI with `--repo`). See `docs/agents/issue-tracker.md`.

### Triage labels

Default five-role vocabulary: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.
