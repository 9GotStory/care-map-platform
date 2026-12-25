---
status: accepted
---

# The Audit Log is a platform record separate from operational logs, and sensitive actions fail closed without it

**Amended by ADR-0044 (2026-12-25):** copying from the source is audited once for each Source Update, not once for each record. The text below records the original decision.

Several ADRs require auditing but none defines the audit log itself. The legacy system keeps its audit trail in a sheet of the same spreadsheet as the data, editable by its owner, with national IDs in before/after values and no viewer. The ThaiPHC Portal's `audit_logs` table is append-only by comment only, and is read with database commands. The starter template's error handler returns a 500 and records nothing, and it enables Workers observability with no guidance on what must stay out of logs. Research found that Workers logs store the method and URL of every request and everything passed to `console.log`, may be stored in Cloudflare's core data centres globally, and are kept at most 7 days.

We therefore keep two things strictly apart. The `Audit Log` is an accountability record in D1, owned by the platform, written through one central audit service used by every `Module`. The `Operational Log` is for diagnosing faults and is held by Cloudflare. Mixing them would put the record of who viewed whom in a place we cannot choose, where it disappears in a week.

## Considered Options

- **One log for both purposes:** Rejected for the reason above.
- **Store before and after values in audit entries, as the legacy system does:** Rejected; the audit log would become a copy of health data, including data later disposed of (ADR-0011).
- **Sample or reduce audit events to save quota:** Rejected.

## Consequences

Audit Log

- An entry carries, as appropriate: audit event ID, actor ID, action, module ID, target reference, authorization context, outcome, reason, timestamp and correlation ID. An actor may be a user or a system process.
- Both granted and denied access are recorded (ADR-0009).
- No `Person Identifier`, blind index, health data, or before/after value is stored. Domain history remains the responsibility of the domain's owner.
- A traceability policy states what is recorded for list, map, search, detail and export, without keeping more copies of personal data than needed.
- Nobody may claim that access to an individual can be traced after the fact where the evidence kept is not sufficient to show it.

Integrity and authorization

- The architecture is append-only in normal use. There is no API to edit or delete an ordinary audit record.
- `Audit Viewer` is a separate permission, not part of `System Administrator`. Reading and exporting the audit log are themselves recorded.
- A technical spike evaluates database-level enforcement and a tamper-evident mechanism on D1. The limits that apply to anyone with direct database access are stated plainly.
- Audit records are disposed of only through an approved `Data Disposition` under their retention policy.

Fail closed

- If a mandatory audit event cannot be recorded, the data is not disclosed and the action is not performed. This covers `Identifier Reveal`, `Identifier Search`, export, `Emergency Access` and protected data access under ADR-0009.
- A state-changing operation keeps the domain change, its audit event and its outbox event atomic, as far as each applies.
- Tests cover audit failure, partial failure and unauthorised modification of the audit log.

Operational logging

- Logging is structured, with log level, error code and correlation ID.
- It never records personal data, health data, credentials, tokens, or request and response bodies that hold sensitive data.
- Workers' automatic request logging, URLs, query strings and exception logging are checked, not only `console.log`. A `Person ID`, or anything linkable to a person, must not leak through a URL or platform log.
- The observability configuration is checked before production is switched on. No external logging platform is added in V1.

Retention and monitoring

- The audit log has its own retention policy (ADR-0011); no period is set before the legal and privacy review.
- Review rounds are set for `Emergency Access`, `Identifier Reveal`, export and suspicious access patterns.
- Storage growth and D1 resource consumption are assessed from real usage. Mandatory auditing is never reduced, and audit events are never sampled, to save quota.
