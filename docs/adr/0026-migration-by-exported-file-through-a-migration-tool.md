---
status: accepted
---

# Legacy data arrives as an exported file through a migration tool; nothing connects to the legacy system

**Amended by ADR-0051 (2026-12-26):** an AI agent may read a record of a real person from the two sources, once the office has approved it in writing (OI-86).

**Amended by ADR-0044 (2026-12-25):** the legacy file supplies only what Care Map records, not the people. The text below records the original decision.

Care Map is rebuilt in full as a greenfield replatforming (ADR-0019). The legacy Google Sheet is only a source of data for migration. An operator exports the data from Google Sheets to a file, and a migration tool brings that file into D1. The tool covers validation, mapping, import, `Duplicate Detection` and `Data Quality Review`. It is tested with `Synthetic Data` before any real data is used.

A broader proposal (cutover sequencing, use of the legacy kill switch, a rollback rule, retirement of the legacy spreadsheet) was set aside: stopping and retiring the legacy system is separate work outside the scope of building the new system.

## Considered Options

- **Read from Google Apps Script or the Sheet directly, or synchronise the two systems:** Rejected. The new system does not connect to GAS, does not change GAS, and has no synchronisation with the legacy system.
- **Carry over user accounts or legacy code:** Rejected. Neither is migrated; accounts are created through onboarding (ADR-0020) and legacy code is reference only (ADR-0017).

## Consequences

- The migration tool applies the migration rules already set in other ADRs: nothing is resolved automatically where a person must decide (ADR-0004, 0005, 0006, 0007, 0008, 0023).
- Real data is exported and imported by the operator, after `Legal and Privacy Approval`, and does not pass through an AI agent.
- A detailed migration and cutover plan is written when the new system is ready for use, not now. One point for that plan follows from ADR-0023: no legacy `risk_level` becomes a confirmed `Flood Exposure Assessment`, so every `Dwelling` starts in the `Assessment Queue`.
- Stopping service on, and retiring, the legacy system is a separate piece of work.
