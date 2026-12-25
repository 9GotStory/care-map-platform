---
status: accepted
---

# Care Responsibility is explicit, shared between units, and separate from access

**Amended by ADR-0044 (2026-12-25):** the Primary Responsible Unit is the unit the source states; it and the Service Area give a unit its reach; a Supporting Care Unit reaches its Person; Transfer is removed. The text below records the original decision.

**Set aside by ADR-0046 (2026-12-25):** Care Map's product is the Incident Map, and Care Responsibility beyond the unit the source states is not part of it now. The decision is not reversed; what is built of it stays until OI-76 is decided.

The legacy Care Map gives each patient one `hospital_id`, calls the District Health Office a "hospital" (code `00588`), assigns `00588` to any imported row that names no unit, offers no way to change the unit, and uses that same field to decide who may see the record. The registry replaces this with `Care Responsibility`: the fact that a `Service Unit` looks after a `Person` in a stated role and scope over a period, with history. A Person has at most one `Primary Responsible Unit` in effect and any number of `Supporting Care Units`. The `District Health Office` oversees the district; it is not a Service Unit and is never the default. A person with no primary unit is `Unassigned`, which is a real state the office must resolve.

## Considered Options

- **Keep one unit per person that also drives access:** Rejected because responsibility and authorization change for different reasons, and a hospital that follows a person's home oxygen alongside the local รพ.สต. could not be recorded.
- **Assign the unit automatically from where the person lives:** Rejected because a seasonal move to a relative's house would cut off the unit that knows the person.
- **Default unassigned people to the District Health Office:** Rejected because it makes people nobody is looking after appear to be looked after.

## Consequences

- `Transfer` is its own business operation, performed by an authorised person with an audit trail. A `Relocation` may prompt a review of responsibility but never performs a Transfer.
- A `Service Area` (the villages a unit normally covers) may suggest a unit; it never assigns one.
- Being a `Supporting Care Unit` does not by itself grant access to all of a person's data. `Care Responsibility`, authorization and `Module Enrollment` are three separate things.
- Migration: legacy rows whose unit is unclear, including those defaulted to `00588`, go to `Data Quality Review`.
- V1 needs no elaborate shared-care workflow, but the model must not rule one out.
