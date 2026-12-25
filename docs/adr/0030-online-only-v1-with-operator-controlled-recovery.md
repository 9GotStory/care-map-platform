---
status: accepted
---

# V1 is online-only, recovers through Time Travel and operator-held Recovery Sets, and stays on the free tier

**Amended by ADR-0044 (2026-12-25):** a machine outside Cloudflare starts each step of a Source Update. The text below records the original decision.

The platform is used hardest when infrastructure is most likely to fail, and it runs on a free plan with no service-level agreement. Research found that D1 Time Travel on the free plan restores within 7 days and that its storage location is undocumented; that long-term backup must be built by the customer; and that when a daily D1 quota is exhausted (5 million rows read, 100,000 written) queries stop until 00:00 UTC, which is 07:00 in Thailand. The legacy system has no offline mode and no backup mechanism in its code. V1 is an online-only application: there is no offline mode and no local database on users' devices. When the system is unavailable, field work is supported by a `Handoff Export` prepared in advance, under the rules already set in ADR-0009 and ADR-0022.

We rule out an offline mode because it would put health data on staff devices, changing the whole security model and running against the bans on keeping tokens, identifiers and imported data in the browser (ADR-0020, ADR-0022, ADR-0033); it should not arrive without a deliberate decision.

## Considered Options

- **An offline-capable application:** Rejected for V1, for the reason above.
- **Rely on Time Travel alone:** Rejected; it sits with the same provider as the database and reaches back only 7 days.
- **Secondary infrastructure or failover:** Rejected for V1.

## Consequences

Continuity

- Storage, access, lifetime and secure disposal of `Handoff Export` files are defined.

Backup and recovery

- D1 Time Travel is first-line recovery for damage within its window.
- An encrypted `Recovery Set`, controlled by the `Operator`, serves long-term recovery. It states the database schema version, application `Release`, backup timestamp, integrity check and key version.
- Backups are stored apart from the repository, and recovery keys travel a separate path (ADR-0022). Backup retention follows ADR-0011.
- A backup and recovery runbook is written, and recovery is tested with `Synthetic Data`, before production readiness sign-off.
- A production backup is never restored into development or staging.

Safe restoration

- Before the system reopens after a restore, data integrity, authorization, audit log, outbox and module lifecycle are checked.
- Data that has been through `Data Disposition` is never brought back from a backup (ADR-0011). The `Disposition Record` used for that check is stored apart from the recovery point and protected under a retention policy. A `Person ID` or pseudonymous reference in it is not treated as anonymous data.
- A restore needs the `Operator`'s approval and passes recovery verification before service resumes.

Resources and quota

- The Cloudflare free tier remains the target. No paid service is upgraded automatically.
- D1 read and write usage, storage, Worker usage and scheduled jobs are tracked against a warning threshold and a critical threshold.
- Non-essential background jobs are reduced or suspended as resources near their ceiling, without affecting mandatory `Lifecycle Obligations`.
- Query optimisation, indexes and pagination reduce consumption. Security controls are never weakened and mandatory auditing is never skipped to save quota.
- Capacity is tested with `Synthetic Data` that simulates heavy use during a hazard event.

Incident response

- An incident response runbook covers service outage, data corruption, quota exhaustion and data breach.
- RPO and RTO are set and endorsed by the person responsible at the office.
- An AI agent has no right to back up, restore, or act on production data.
- No external monitoring or disaster-recovery platform is added in V1 without need.

Not decided here, pending capacity testing and operational review: backup frequency, retention period, RPO, RTO and quota thresholds.
