---
status: accepted
---

# Suspect snapshots in git history are investigated by a person before any template adoption

**Amended by ADR-0051 (2026-12-26):** real data may be looked at to design and test Care Map on the Operator's machine. None is in this repository, and tests use Synthetic Data only.

**Architecture decision: accepted.** The approach below is approved.
**Privacy investigation result: REAL PERSONAL DATA.** Classified by the Product Owner on 2026-12-09 (see Result). The privacy review is open (OI-02) and covers this repository only; under ADR-0036 the new platform starts in a new repository and development does not wait for it.
**Not approved:** history rewrite, force push, or any change to production.

Three browser-automation artifacts were committed to this repository and later deleted from the working tree (`40dcf21`, 2026-08-17). They remain in history and are reachable from `origin/main`. Only metadata has been examined:

| Path in history | Size | Added in |
|---|---|---|
| `.playwright-mcp/page-2026-08-03T23-17-23-028Z.yml` | 0 bytes | `d7b4864` (2026-08-04) |
| `.playwright-mcp/page-2026-08-13T04-56-43-603Z.yml` | 7,477 bytes | `6d5f6b2` (2026-08-13) |
| `.playwright-mcp/page-2026-08-13T04-57-00-179Z.png` | 216,583 bytes | `6d5f6b2` (2026-08-13) |

The first is empty. The other two, a text snapshot of a page and a screenshot, were added in a commit titled "implement patient management module" and may show real patient data. As of 2026-12-08 the repository is private, has one collaborator, no forks and no tags, and is cloned by the Cloudflare Pages Git integration for builds. No other data-like file (spreadsheet, CSV, database) appears anywhere in history.

We decided that a person looks before anything is rewritten: rewriting history changes nearly every commit SHA and cannot be undone, so it is not done on suspicion, but real patient data must not be carried into every future clone of the platform.

## Investigation

- The operator, or another authorised person, inspects the two non-empty files personally on a local machine, extracted to a temporary, access-restricted location outside the repository.
- The content is never sent through an AI agent, a chat, an external API or a cloud service.
- Only the classification is recorded here (real personal data / test data / no personal data), with who checked and when. No personal data is written into this ADR.
- If neither file holds real data: record the evidence of the check and keep the git history.
- If real data is found, or the question cannot be settled: the status stays "privacy review pending" and template adoption stays suspended.

## Result (2026-12-09)

- **Classification: real personal data.** The Product Owner inspected the files locally on 2026-12-09, outside the repository and without passing their content through any AI agent, chat or external service. No content is recorded here.
- **Exposure through Cloudflare Pages: probably none, still to be confirmed.** At the commit that added the files (`6d5f6b2`), the build was `tsc -b && vite build` with `pages_build_output_dir = "dist"`. Vite copies only `public/` into `dist`, so files under `.playwright-mcp/` at the repository root would not have been part of any deployment. This is inferred from the repository. Whether the Pages project used these settings between 2026-08-13 and 2026-08-17 is checked as part of OI-03. The repository was still cloned into the Pages build environment.
- **Open:**
  - the PDPA assessment, which needs the person responsible for PDPA named under OI-07;
  - the scope of access;
  - the remediation decision.
- **Not covered by ADR-0035.** The Product Owner's risk acceptance does not cover a possible breach.

## If real patient data is found

- The person responsible for PDPA is told promptly, to assess whether this is a breach and what the law requires. A private repository is not evidence that no breach occurred.
- The scope of access is established: GitHub, collaborators, local clones, Cloudflare Pages, build artifacts and caches.
- No history rewrite or force push happens without specific approval.
- If the original repository must be kept as evidence, it is encrypted, access-restricted and given a retention policy.
- An approved rewrite uses `git-filter-repo` and checks every branch, ref and path involved. GitHub Support and Cloudflare are contacted about data or copies that may remain. A mapping of old to new commit SHAs is produced and affected documentation is updated. The old history is prevented from re-entering from a local clone or an old branch.
- The remediation is verified before template adoption is allowed.

## Prevention

- The `.gitignore` entries for `.impeccable/`, `.playwright-cli/` and `.playwright-mcp/` stay.
- An artifact protection gate runs in CI and in local verification, alongside Gitleaks and a sensitive-artifact policy. It rejects Playwright artifacts, database dumps, production data, logs, secrets and unauthorised data files. It does not reject all images: design assets and approved synthetic test fixtures are allowed.
- Real personal data is never used to test the UI or to produce design artifacts.

## Legacy production security

Superseded by ADR-0019 where the two differ: the risks are registered now, and remediation is not part of this project.

- Legacy security remediation is a workstream separate from the replatforming.
- The risk from the legacy system's GAS endpoint, session token, API authorization and patient-data exposure is assessed now. High-risk weaknesses are not all deferred to the day the legacy system is retired.
- Public identifiers are distinguished from secrets, and no value that affects production is changed without approval.
- The fact that the legacy system already processes patient data through Cloudflare Pages and Google Apps Script is added to the legal and privacy review (ADR-0010, ADR-0012).
