---
status: accepted
---

# The new platform starts in a new repository with a clean history

**Amends ADR-0017** (where the template is adopted) **and ADR-0018** (what the privacy review blocks).

**Amended by ADR-0048 (2026-12-26):** the repository and the Split Repository Contract stand; its contents are to start again from a later state of the same template, when the Product Owner instructs.

On 2026-12-09 the investigation of ADR-0018 found real personal data in two files in this repository's git history (OI-01). ADR-0017 had placed the new platform on a long-lived branch of this repository. That would carry the data into every clone of the new platform, and the history could be cleaned only by a rewrite. A rewrite waits for the PDPA assessment and a specific approval (OI-02). The Product Owner directed that the privacy review must not hold up development.

## Decision

- The new platform is built in a **new private repository**. Its first commit is the starter template at the pinned commit of ADR-0017, taken as a file snapshot, with no history from this repository or from the template.
- **What moves to the new repository:** the project's own documents, as files without their history:
  - `GLOSSARY.md`, `DESIGN.md` and `docs/`;
  - the agent configuration in `CLAUDE.md` and `docs/agents/`.

  They are written under the Synthetic Data rule and hold no personal data, endpoint or secret. They are scanned with Gitleaks before the first commit.
- **What stays here:** this repository stays the legacy system's home and its read-only business reference. No legacy source, `.env*` file, `gas/` code or any file from this history is copied into the new repository; the Legacy Feature Parity Checklist and the ADRs carry what the new system needs. This replaces ADR-0017's `legacy/` folder.
- **Issues stay** in this repository's tracker; the new repository's agent configuration points to it. This repository's issues hold no personal data.
- The new repository is **not connected** to Cloudflare Pages, Workers Builds or any deployment until the Production Readiness Sign-off (ADR-0034). Its first push therefore deploys nothing, and OI-03 no longer gates it. OI-03 remains a check on the legacy repository.
- **OI-01 and OI-02 do not gate development.** OI-02 continues in parallel and runs on this repository only: the PDPA assessment, the scope of access, and any rewrite or other remediation.

## What still holds

- Template adoption still requires the template baseline to be verified before and after (OI-28, ADR-0017).
- Implementation starts only on the Product Owner's instruction.
- Synthetic Data only (ADR-0018, ADR-0034).
- The prevention rules of ADR-0018 apply in the new repository from its first commit: ignored Playwright and Impeccable artifact folders, Gitleaks, and the artifact protection gate.
- **Notification is not deferred.** Finding real data obliges the organisation to consider notifying under the PDPA. This decision does not postpone that, and ADR-0035 does not cover it.

## Considered Options

- **Keep the long-lived branch here and wait for OI-02:** Rejected by the Product Owner, because development would wait on a legal assessment and a history rewrite.
- **Keep the branch here and adopt the template anyway:** Rejected, because the real data would travel with every clone of the new platform.
- **Rewrite this repository's history now:** Not allowed before the PDPA assessment and a specific approval (ADR-0018). The rewrite is irreversible and would change every commit SHA cited in the documents.

## Consequences

- The reason ADR-0017 gave against a new repository (losing history, labels and documents) is weighed again. The documents move as files and the labels are recreated. The history of how the documents were written stays here, alongside the legacy code it describes.
- Commit SHAs cited in the documents refer to this repository.
- Ticket gates that name OI-01, OI-02 or OI-03 are read under this decision: development is gated by the new repository existing, OI-28 and the Product Owner's instruction.
