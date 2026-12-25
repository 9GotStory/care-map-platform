---
status: accepted
---

# Person ID is independent of identity documents, and people are never merged automatically

**Amended by ADR-0044 (2026-12-25):** Person Merge is removed, and a Record Relink is the only joining left. A national ID is kept as the source states it, even when it fails its check or is stated twice. The text below records the original decision.

**Set aside by ADR-0046 (2026-12-25):** Care Map's product is the Incident Map, and the Person ID and Person Merge are not part of it now. The decision is not reversed; what is built of it stays until OI-76 is decided.

The legacy Care Map requires a 13-digit national ID to create a patient, matches imports on it, validates it only by length on edit (so two rows can end up sharing one), never checks its check digit, and stores a bare age with no date of birth. In the registry a `Person ID` is a system-generated UUID with no business meaning that never changes and is never reused. Document numbers are `Person Identifiers`, kept apart from `Person Identity`, of several types and issuers, and optional: a person can be registered without a national ID when the reason and their `Identity Verification` status are recorded. Possible duplicates are only flagged; two people become one only through a `Person Merge` confirmed by an authorised person.

## Considered Options

- **Use the national ID as the person's key:** Rejected because correcting a mistyped number would change a permanent key, and people without a national ID, often the most vulnerable, could not be registered.
- **Merge automatically on matching national ID or name:** Rejected because a wrong merge fuses two people's health data and is far harder to undo than a duplicate is to live with.

## Consequences

- A national ID must pass format validation, its check digit and a uniqueness constraint. `Identifier Validation` is not `Identity Verification`: a well-formed number does not prove it belongs to the person.
- No national ID and no date of birth is ever fabricated. `Date of Birth` may be a full date, a year only, or unknown.
- Where the legacy data has only an age, it is kept as a `Recorded Age` with its reference date and source, and is never converted into an exact date of birth.
- `Person Merge` carries an audit trail and a plan for undoing a wrong merge. It must reconcile conflicting data, health history, memberships, enrollments and relationships without losing or arbitrarily overwriting any of them.
- The merged-away `Person ID` remains as an alias leading to the `Canonical Person ID`, so module references to it keep working.
- Data imported from several service units carries its `Source Record` (source system and source record identifier) so that repeated imports are idempotent.
- Encryption, search, masking and access rights for `Person Identifiers` are decided in ADR-0022.
