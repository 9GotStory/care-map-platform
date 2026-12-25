---
status: accepted
---

# A registration lifecycle and a separate vital status replace `hidden`

**Amended by ADR-0044 (2026-12-25):** Inactive is reached without a review, Registration Review is removed, and absence from the source marks a person Not in Source without changing a status. The text below records the original decision.

**Set aside by ADR-0046 (2026-12-25):** Care Map's product is the Incident Map, and the registration lifecycle is not part of it now. The decision is not reversed; what is built of it stays until OI-76 is decided.

The legacy Care Map has two ways for a patient to disappear: `patient_status = deceased`, with no date or source, and a `hidden` flag that stands for every other reason (moved away, entered by mistake, duplicate) with no reason recorded. Its import also hides anyone in the sheet who is missing from the uploaded file. The registry replaces both with two independent facts. `Registration Status` is `Active`, `Inactive`, `Moved Out` or `Registered in Error`. `Vital Status` is alive, `Deceased` or unknown. They are kept apart so that whether someone is alive is never mixed up with whether they are registered. Every change of either records its effective date, recorded date, reason, actor, data source and history.

## Considered Options

- **Keep a single hide flag with an optional reason:** Rejected because the reasons have different consequences: someone who moved out may return, someone deceased must not be counted for evacuation, and a mistaken record must not appear in past statistics.
- **Fold death into the registration status:** Rejected because a person can be of unknown vital status while still registered, and the two change for unrelated reasons.

## Consequences

- `Inactive` means no `Vulnerability Membership` is in effect and a review found no reason to stay `Active`; it is not reached automatically.
- Confirmed death ends the person's memberships, `Residence`, `Care Responsibility` and every active `Module Enrollment`, with history kept. This is the one exception to ADR-0002: every module must end its active enrollment, though it may keep history and carry out after-the-event work for purposes it is permitted.
- The confirmation of death is a `Domain Event` owned by the registry. The platform's `Lifecycle Coordinator` then sends a `Lifecycle Command` to every module concerned, including a `Suspended` module and any module with a `Lifecycle Obligation` outstanding; the module ends its active enrollment and confirms the outcome (ADR-0013).
- While a module has yet to act, the latest `Vital Status` is checked with the registry so that nothing is done that conflicts with the person's status.
- No enrollment history or operational history is deleted automatically.
- A mistaken record of death is put right through a correction workflow, and an earlier enrollment is never reopened automatically.
- `Moved Out` and `Inactive` people can return to `Active` under the same `Person ID`, after the conditions for registration are checked again.
- `Registered in Error` is distinct from `Person Merge`, is excluded from valid counts in reports while keeping its audit trail, must allow past reports to be corrected, and can itself be reversed by an authorised person if set by mistake.
- Absence from an import file changes no `Registration Status`, `Vital Status` or membership; it goes to `Data Quality Review`.
- Migration: a legacy `hidden` row is never interpreted automatically as deceased, moved out or registered in error.
- No module changes a person's status in the registry directly.
- There is no hard delete in normal use. Real deletion or anonymization happens only through `Data Disposition` under a `Data Retention Policy` (ADR-0011) and the PDPA process (ADR-0010).
