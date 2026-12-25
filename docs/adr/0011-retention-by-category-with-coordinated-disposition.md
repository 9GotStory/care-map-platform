---
status: accepted
---

# Retention is set per data category, and the registry coordinates disposition of a person's data

**Amended by ADR-0037 (2026-12-10):** Pending Sign-ins are kept for seven days and then deleted automatically, without review. The text below records the original decision and still governs every other category.

**Amended by ADR-0044 (2026-12-25):** Not in Source is a retention trigger for a Person; a Population Record that never became a Person and is Not in Source is deleted automatically; a mark stays on the Population Record after disposition. The text below records the original decision.

The legacy Care Map deletes only expired sessions; hidden patients, the deceased and an audit log that stores national IDs in its before/after values are kept forever under no rule. In the replatformed system a `Data Retention Policy` exists per domain, `Processing Purpose` and data category, each with a version, a `Retention Trigger`, a period, a disposition method and an owner. Each `Module` is responsible for retention of its own data, and the registry coordinates `Data Disposition` for a whole `Person` across all modules. No retention period is fixed as a number until `Legal and Privacy Approval` (ADR-0010); this ADR decides the structure only.

## Considered Options

- **One retention period for the whole platform:** Rejected because everything would be kept as long as the longest-lived category, against data minimisation.
- **Fully automatic disposal:** Rejected for V1; the system finds what is due, but a person approves before anything is disposed of.
- **Always delete at the end of retention:** Rejected because past statistics, such as how many people were evacuated in a given year, would change as data expired.

## Consequences

- `Anonymization` is used when a statistical purpose remains and re-identification can truly be prevented; otherwise `Permanent Deletion`. Pseudonymized data, still linkable to a `Person ID`, is not anonymous.
- A `Retention Hold` states its reason, scope, approver, start date and review date. Disposal is never suspended indefinitely.
- A module legally required to keep data longer than the registry goes to legal and privacy review first; it neither deletes nor keeps on its own judgement.
- Disposition follows Preview → Review → Approval → Execute → Verify → Audit, is idempotent, can be retried, and can be shown to have completed in every module.
- Disposition covers D1, caches, backups, exports, temporary files and `Person ID` aliases, each under the policy for its kind.
- Data that has been through `Data Disposition` is never brought back from a backup. Collecting the same data again under a new legal basis is a separate process, not a restoration.
- The audit log has its own retention policy and must not become a backup copy of health data that has been deleted.
- Every new module must support retention and the person-level disposition contract before it is switched on.
