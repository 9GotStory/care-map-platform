@AGENTS.md

## Care Map

This repository is the new Care Map platform for สำนักงานสาธารณสุขอำเภอสอง. It started on 2026-12-09 from the starter template at commit `38f6549` and the project's documents, with a clean history (ADR-0036). The legacy system and the history of these documents stay in `9GotStory/care-map`.

- `GLOSSARY.md`, `docs/adr/` and `DESIGN.md` are canonical. Where `AGENTS.md`, `CODING_STANDARDS.md` or anything under `docs/template/` (the template's own ADRs, glossary and deployment guide, kept for reference) disagree with them, the Care Map documents govern.
- Synthetic Data only (ADR-0018). No real personal data, endpoint URL or secret in any file, test, fixture, commit or log.
- This repository is not connected to any deployment (ADR-0036, ADR-0034). Never run `wrangler deploy`, `--remote` commands, or add deployment workflows.

## Workflow

Every ticket follows the Matt Pocock skills workflow, and so does fix-up work after a review. **Announce** each step as you enter it, naming the step and its skill (for example "Build · `tdd`: red, slice 3"). This way the user can follow the workflow while it runs.

1. **Start:** a ticket starts when the user types `/implement <ticket>`. So do `/grill-with-docs`, `/to-spec`, `/to-tickets`, `/triage` and `/impeccable shape`: each is the user's to type.
2. **Build:** load `tdd` and work in vertical slices, one test at a time:
   - write one failing test and watch it go red;
   - write the least code that passes it;
   - then write the next test.

   Every behaviour change enters through a red test, refusals and user-facing messages included. Refactoring belongs to review.

3. **UI:** this step applies when the branch changes `src/client/`.
   - Load `impeccable` and critique the changed screens against `DESIGN.md`. Fix what it finds test-first.
   - Then run `pnpm dev` and open each changed screen with `playwright-cli`, at desktop and mobile widths. Take a screenshot of each and show the screenshots to the user.

   The step is done when every changed screen has been critiqued and seen in a real browser.

4. **Review:** before opening a PR that changes code:
   - run `code-review` against `main`, with the Standards and Spec sub-agents in parallel;
   - show the user both reports, under Standards and Spec;
   - fix each finding test-first, or list it in the PR body as a follow-up.

   The step is done when every finding is one or the other.

5. **Ship:**
   - The Verification Gate and Gitleaks (`--redact=100`) pass.
   - The PR has a Conventional Commit title, and its body comes from the `pr` skill. The body also has:
     - `## Review`, with `### Standards` and `### Spec` giving the reports and what became of each finding;
     - for a UI change, `### UI` under `## Evidence`, recording the `impeccable` critique and the `playwright-cli` check.

     Open the PR with `gh pr create --body-file`. The hook `.claude/hooks/pr_gate.py` denies a PR whose body lacks these sections.

   - CI is green.
   - Squash-merge, close the ticket in `9GotStory/care-map`, and report to the user in Thai.

After a context compaction, the hook `.claude/hooks/workflow_reminder.py` puts this section back into context.

## Agent skills

### Issue tracker

Issues live in GitHub Issues for `9GotStory/care-map`, not this repository (via the `gh` CLI with `--repo`). See `docs/agents/issue-tracker.md`.

### Triage labels

Default five-role vocabulary: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.
