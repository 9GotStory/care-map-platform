---
status: accepted
---

# The central registry is a Vulnerable Person Registry

**Amended by ADR-0044 (2026-12-25):** people now come from a read-only Population Copy of the public-health source. The registry stays the people with a membership, and legacy data no longer seeds it. The text below records the original decision.

**Amended by ADR-0046 (2026-12-25):** a Vulnerability Membership is no longer what puts someone in view; the Incident Map shows people of the Population Copy.

The legacy Care Map is a list of about 350 bed-bound and home-bound patients, every one of whom has an ADL group. The replatformed system's central registry is instead a `Vulnerable Person Registry`: it holds any `Person` in Song district who belongs to at least one `Vulnerability Group`, with an `ADL Assessment` as one fact in their `Health Profile` and not a condition of entry. We chose this because the second module, PM2.5, mostly concerns people the legacy list cannot admit (a four-year-old with asthma has no ADL score), and a registry that cannot hold them would force each module to keep its own list of people.

`Person Identity`, `Health Profile`, `Vulnerability Membership` and `Module Enrollment` are four separate things. A `Person` has exactly one permanent `Person ID` and may hold several memberships and several enrollments at once.

## Considered Options

- **Keep an ADL patient registry:** Rejected because every non-ADL module would need a parallel person list, ending the single source of truth at the second module.
- **Register the whole district population:** Rejected because it would hold health data about people with no purpose to justify it, against PDPA data minimisation, and it depends on a population data source the legacy system never had.

## Consequences

- Adding a `Vulnerability Group` or a `Module` must not require changing the core `Person` schema.
- Ending a `Vulnerability Membership` or a `Module Enrollment` never deletes the `Person` or their history by itself; removal happens only under a `Data Retention Policy` (structure in ADR-0011; periods not yet set).
- The registry is not a full medical record system and does not grow into one.
- Legacy data is a `Migration Baseline` only: it seeds the registry but does not constrain its structure.
