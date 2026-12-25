---
status: accepted
---

# People who live together share a Dwelling, and there is no Household

**Amended by ADR-0044 (2026-12-25):** a Dwelling has no "verified" state for its location, and Persons whose source address is one house share a Dwelling from the start. The text below records the original decision.

The legacy Care Map stores an address and a pair of coordinates on every patient row, so two bed-bound people in the same house are two pins that drift apart whenever one is corrected. The registry instead has a `Dwelling`: one physical place with a permanent `Dwelling ID`, its address, its location and whether that location has been verified. A `Residence` is the fact that a `Person` lives at a `Dwelling` during a period, and several Persons may live at the same one. We chose this because the unit that responders act on is the house (a boat collects from a house; an air purifier is issued to a house), not the individual.

## Considered Options

- **Keep address and location per person:** Rejected because locations of the same house diverge and responders see one house as several places.
- **Model a full Household with every occupant and a head of household:** Rejected because it records people who are not vulnerable, which contradicts ADR-0001 (not a population registry), and the `Care Network` already covers the occupants who matter to care.

## Consequences

- `Dwelling Correction` (the record was wrong) and `Relocation` (the person moved) are different business operations and are never performed through the same action.
- A `Dwelling Correction` reaches every `Module` that uses the Dwelling, but never rewrites a module's past assessments.
- `Dwelling Merge` requires a person to check and confirm. Matching house number or coordinates alone never merges two Dwellings, including during migration of legacy rows.
- A `Caregiver` who is already a `Person` is referenced by `Person ID`; their details are not entered a second time.
- A `Module` may work at the level of a Person or of a Dwelling under its own rules.
- Hazard-specific facts about a house, such as its flood risk or whether it received an air purifier, belong to the module and are never added as fields on the registry's `Dwelling`.
- Occupants unrelated to the system's purpose are not recorded.
