---
status: accepted
---

# Data enters through the screens or through declared Import Profiles, under the same rules

**Amended by ADR-0044 (2026-12-25):** a Source Update is a third way in, and direct integration with the public-health source is part of V1. The text below records the original decision.

ADR-0026 settled the one-off migration but not how data arrives afterwards. In the legacy system, file import is a routine administrator task that accepts any column of the patient table, has a "replace" mode that clears a value when a cell is blank, and hides anyone missing from the file; administrators also edit the spreadsheet directly, bypassing validation and audit. Several ADRs already assume continuing imports (ADL results in ADR-0005, data from several service units in ADR-0006, chronic-disease lists in ADR-0024). V1 supports two ways in: entry through the UI, and `Data Import` from a file. The migration tool and routine import share one import foundation and the same domain application services, so the rules agreed in other ADRs apply to all data and not only to what is typed by hand.

## Considered Options

- **Manual entry only, with import reserved for migration:** Rejected because recurring batches (an annual ADL round, a unit's list of people) are real and would push people toward editing the database.
- **A generic import that maps arbitrary columns, as the legacy system has:** Rejected because it bypasses domain rules.
- **A generic ETL platform or visual import builder:** Rejected for V1.
- **Direct integration with external health systems:** Not in V1.

## Consequences

Architecture

- Migration workflow, routine import workflow and their permissions are separate, though the foundation is shared.
- Every route passes the same validation, authorization, audit and domain rules. Direct database editing is not a normal operating procedure.

Import Profile

- An `Import Profile` is static, with profile ID, version, domain owner, source, allowed fields, permission and `Processing Purpose`.
- A `Module` declares its profiles in its `Module Manifest`; the registry owns the profiles for registry data.
- An import template and a description of the data to fill in can be downloaded.
- Arbitrary column mapping and generic table import are not allowed.

Workflow

- Upload → Validate → Match → Preview → Review → Confirm → Import → Reconcile.
- The preview shows counts of new records, changed records, duplicates, conflicts and records failing validation.
- Authorization and data validity are checked again before commit.
- An `Import Batch` has a batch ID, `Source Records`, idempotency and resumable execution. Partial failure is supported, with the outcome and status of each row shown.
- File size, row count and resource consumption are limited.

Data integrity

- A blank cell is not an instruction to clear existing data.
- Absence from a file changes no `Registration Status` and no `Module Enrollment`.
- Persons are never merged automatically; conflicts go to `Data Quality Review`.
- Newer data is never overwritten automatically by older data.
- Provenance and import history are kept under a retention policy.

Security and extensibility

- Files are parsed in the client and validated on the server; the browser's validation result is never trusted.
- Neither the original file nor imported data is kept in persistent browser storage. Temporary data needed by the workflow has a stated lifetime and disposal.
- Data from a file is never sent to an external service.
- Adding a module's `Import Profile` must not require changing the registry schema or the shared import foundation unnecessarily.

Not decided here, left to product discovery with the people responsible: the actual list of import profiles, file formats, columns, and the source systems for ADL and chronic-disease data.
