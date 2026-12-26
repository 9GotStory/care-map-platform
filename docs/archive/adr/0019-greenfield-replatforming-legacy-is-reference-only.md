---
status: accepted
---

# The replatforming is greenfield; the legacy system is a reference and a migration source only

A proposal to harden the legacy system as part of this project (ten fixes to its GAS endpoints, proxy, login and audit) was rejected. The goal of this project is to build a new Care Map on the Worker starter template, not to refactor or improve the legacy system. Source code, database schema, backend, authentication and frontend are developed new, following the target architecture, in the existing repository with its history preserved (ADR-0017, ADR-0018). The legacy system serves only as a business reference and as the source for data migration.

## Considered Options

- **Fix the higher-risk legacy weaknesses now, inside this project:** Rejected. It spends effort on a system that is to be retired, and every change to it risks breaking production, which has no tests and no staging environment.

## Consequences

- None of the ten proposed legacy fixes is carried out under the replatforming project.
- Security findings about the legacy system are recorded in the Legacy Security Risk Register (`docs/legacy/security-risk-register.md`).
- Deferring a fix is not acceptance of its risk. Risk acceptance is a separate, explicit decision by the responsible person.
- A finding judged urgent is put forward as a separate security remediation task, to be considered and approved on its own.
- Legacy production is never changed or deployed without approval.
- Priority goes to building the new system and retiring the legacy system safely.
- This supersedes the "Legacy production security" section of ADR-0018 where the two differ: the risks are registered now; remediation is not part of this project.
