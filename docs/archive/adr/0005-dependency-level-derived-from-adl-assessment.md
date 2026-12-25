---
status: accepted
---

# Dependency Level is derived from the ADL Assessment, and ติดสังคม is not a Vulnerability Group

**Amended by ADR-0044 (2026-12-25):** a Dependency Level may come from the source or from a Staff Confirmation with no ADL score, and a membership needs no assessment. The text below records the original decision.

**Set aside by ADR-0046 (2026-12-25):** Care Map's product is the Incident Map, and the ADL Assessment and a Dependency Level worked out in Care Map are not part of it now. The decision is not reversed; what is built of it stays until OI-76 is decided.

In the legacy Care Map the ADL score cannot be edited but the ADL group can, and nothing ties them together, so a score of 3 can sit beside the group "ติดบ้าน" with no way to know which is true. In the registry an `ADL Assessment` is a dated `Health Assessment` kept as history, and the `Dependency Level` (ติดเตียง / ติดบ้าน / ติดสังคม) is always worked out from its score under approved, versioned `Assessment Criteria`; it can never be edited apart from the score. `Bed-bound` and `Home-bound` are `Vulnerability Groups` whose memberships the registry begins and ends from the `Current Assessment`. `Socially Active` (ติดสังคม) is a Dependency Level but not a Vulnerability Group, because it means the person manages without help.

## Considered Options

- **Keep the group freely editable beside the score:** Rejected because the two contradict each other and neither can be trusted.
- **Make ติดสังคม a Vulnerability Group too:** Rejected because everyone ever assessed would then be vulnerable forever, and the word would stop meaning anything.

## Consequences

- The platform must let staff record an ADL Assessment (date, assessor, data source, criteria version), which the legacy system cannot do. A changed condition means a new assessment, not an edit.
- The `Current Assessment` is chosen by the date the assessment was carried out, not the date it was imported, and only confirmed assessments count.
- `Not Assessed`, `Assessment Unknown` and a confirmed result are three distinct states.
- Ending an ADL-based membership affects no other membership and cancels no `Module Enrollment` by itself (ADR-0002).
- The ADL `Assessment Criteria` need sign-off from the responsible health officer before real use, and apply only to the population they suit.
- Migration: where a legacy score and group disagree, both original values are kept and the record goes to `Data Quality Review`; neither is picked automatically.
- Migration: a legacy person at ติดสังคม with no other membership goes to `Registration Review` and is never deleted during migration.
- `Health Assessment` is general so other kinds can be added later; the `Health Profile` is not built around ADL.
