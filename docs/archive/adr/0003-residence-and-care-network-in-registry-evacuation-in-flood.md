---
status: accepted
---

# Residence and Care Network live in the registry; evacuation planning lives in Flood

**Amended by ADR-0044 (2026-12-25):** Health Volunteers are no longer recorded in Care Map; the source names them. The Care Network keeps the caregivers staff record. The text below records the original decision.

**Set aside by ADR-0046 (2026-12-25):** Care Map's product is the Incident Map, and the Care Network and evacuation planning are not part of it now. The decision is not reversed; what is built of it stays until OI-76 is decided.

The legacy patient row mixes where a person lives, who cares for them, their evacuation place and their oxygen use into one record. We place each by who needs it and what it describes. `Residence` and `Care Network` are facts every `Module` must see identically and that change without the person's identity changing, so they belong to the `Vulnerable Person Registry`, apart from `Person Identity`, each with history. `Medical Device Dependency` (oxygen equipment and any other device) is a health fact and belongs to the `Health Profile`. `Evacuation Plan` and `Evacuation Location` are a response to one hazard and belong to the Flood `Module`.

## Considered Options

- **Keep address and home location inside Person Identity:** Rejected because moving house would become an edit to who the person is, and past locations would be lost.
- **Let Flood own home location, as the legacy system does in effect:** Rejected because PM2.5 would have to keep a second copy of every location.
- **Make the evacuation place a shared registry fact:** Rejected for now because only Flood plans evacuations; it can be offered through a contract later if another module needs it.

## Consequences

- A `Person` has at most one `Primary Residence` at a time. The model must not rule out temporary residences later.
- A `Care Network` holds several `Caregivers` and several `Health Volunteers` per `Person`, with role, `Primary Caregiver`, status and change history.
- `No Caregiver` and `Caregiver Not Recorded` are different states. The legacy system shows both as "ไม่มีผู้ดูแล".
- Changing a `Residence` does not change the responsible service unit by itself; that follows the separate rules of `Care Responsibility` and `Transfer` (ADR-0007).
- Modules reach registry data only through its public contract and only with the access they have been granted.
- A change to registry data never overwrites a module's past assessments.
- People living at the same place share one `Dwelling` record; see ADR-0004.
