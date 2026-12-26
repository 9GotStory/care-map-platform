---
status: accepted
---

# Care Map is an Incident Map: staff look, and record only where a house stands

**Amended by ADR-0048 (2026-12-26):** what was built before is removed, all of it, and Care Map is built again from the starter template (OI-76 is answered); and staff may add a person the source does not list.

**Amended by ADR-0047 (2026-12-26):** staff record three things, not one (a house's location, Risk Areas and Evacuation Places); the map opens on the Vulnerable Group and counts it and the At-Risk Group inside a chosen area; and the way of working left open below was chosen.

**Amends ADR-0001 and ADR-0044. Sets aside, without reversing, ADR-0001, 0002, 0003, 0005, 0006, 0007, 0008, 0021, 0023, 0024 and 0025, which move to `docs/archive/adr/`.**

Care Map grew into a registry with memberships, assessments, reviews and work queues, a Flood Module that declares events and tracks each person's status, and a PM2.5 Module that enrols and follows people. ADR-0044 took registration out and kept the rest, with lists of its own. On 2026-12-25 the Product Owner, asked to settle the cases that design left open (OI-74), decided that it asks too many steps of a small office. What the office needs is a map to look at when something happens, so that it can plan the work of its staff, and nothing that asks a step of them.

## Decision

Each point is marked **(PO)** where the Product Owner decided it on 2026-12-25, and **(proposed)** where it is the drafter's way of carrying that decision out.

- **(PO)** Care Map's product is the `Incident Map`: a map that staff open when something happens, to see who lives where.
- **(PO)** People come from the `Population Copy`, read-only and one way from the source, as ADR-0044 decided. **(proposed)** Someone appears on the map as the source states them. Nobody is made a `Person` of the registry first: there is no membership, no enrollment and no confirmation to give.
- **(PO)** The map opens on the people the source states as bed-bound or home-bound. Staff widen or narrow it by `Chronic Disease Group`, age band, subdistrict and village.
- **(PO)** The only thing staff record is where a house stands: the location of a `Dwelling`, set with the phone at the house or by a pin on the map. There is no other form. People whose house has no location are listed beside the map, by village.
- **(PO)** When something happens, staff open the map, choose the subdistricts or villages concerned, and see the houses and the list of people with the contact numbers of their `Three Doctors`. Care Map records nothing about the incident: no declared event, no status of a person, no closing.
- **(PO)** Who sees whom, the sign-in and the record of who looked at a person's data stay as they are (ADR-0009, ADR-0020, ADR-0029). None of them is a step in the work.
- **(PO)** Nothing already built is removed by this decision. What becomes of it is decided later (OI-76). Until then no further work is done on it.

## What this changes

| ADR | What changes |
|---|---|
| 0001 | **Reversed in part.** A Vulnerability Membership is no longer what puts someone in view: the Incident Map shows people of the Population Copy. |
| 0044 | **Stands:** the Population Copy and the Source Update, the source as the only place a person's facts are corrected, who reaches whom, the location on the Dwelling and its two ways of being set, the Three Doctors, keeping and deleting Population Records, and every approval before real data. **Not built:** memberships begun by the source or by staff, Staff Confirmation, anything Care Map records beyond the location, Recheck, Registered in Error, Record Relink, the Supporting Care Unit, Emergency Enrollment, the Event Outsider and the work lists. |
| 0002, 0003, 0005, 0006, 0007, 0008 | Set aside: memberships, the Care Network, the ADL Assessment, the Person ID and Person Merge, assigning units and the registration lifecycle are not part of the product now. |
| 0021 | Set aside: there is no public dashboard. |
| 0023, 0024, 0025 | Set aside: Flood Events, Evacuation Status, PM2.5 Episodes, Individual Monitoring and the air-quality provider are not part of the product now. What is built of them stays until OI-76 is decided. |

## Documents and tracker start again

The documents had come to describe three designs at once. On 2026-12-25 the Product Owner decided to start them, and the tracker, from a clean state.

- The eleven decisions set aside move to `docs/archive/adr/`. The other decisions stay in `docs/adr/`: they govern the platform the Incident Map is built on.
- `GLOSSARY.md` keeps only the terms in use and gains `Incident Map`. `PRODUCT.md` and `docs/architecture/overview.md` are written again, short. The earlier glossary, product record, information architecture and screen briefs are in `docs/archive/`, which is for reference only.
- Every issue open in `9GotStory/care-map` on that day was closed as not planned, with a comment saying why, the Specs #1 to #4 included. The one open issue is the Spec of the Incident Map, #352.
- The Product Owner means to start the work over, and the way of working is still to be found. This record fixes what the product is, not how it is built.

## Considered Options

- **Finish the Spec of ADR-0044, with its work lists and its cases:** Rejected by the Product Owner. It asks too many steps.
- **Keep Flood Events and the status of each person in them:** Rejected by the Product Owner. Planning is done from the map, and Care Map follows nothing.
- **Remove what is built now:** Not chosen. It is decided feature by feature, later (OI-76).

## Consequences

- A map cannot show a house nobody located. Locating houses is the one task left to staff, and how far it has come is visible as the houses without a location. The legacy Care Map's locations, about 350, can still come in (ADR-0026, ADR-0044).
- The source records the dependency level for the elderly (ADR-0044). A younger person who is bed-bound is therefore not among the people the map opens on, and nothing in Care Map can add them. Staff find them by village or by disease group, or the level is entered in the source.
- What only staff know is not on the map: a medical device at home, how a person can be moved, a caregiver in the house. If the office wants one of these later, it is a new decision.
- **(proposed)** With no Staff Confirmation and no Recheck, a person whose address changes in the source is shown at the new address. The earlier house keeps its location for whoever lives there.
- Someone the source does not list at an address in the district is not on the map. They are added in the source (OI-77).
- Everything ADR-0044 requires before real data still holds: the Real-Data Gate, the Operator and no AI agent for any record of a real person, the registry's new Processing Declaration (OI-68), now for a narrower purpose, and the source in the External Service Registry.
- The map built so far draws the district's boundaries and no roads. A basemap waits for a map provider (OI-35).
- OI-74 falls away with the cases it listed. OI-73 is answered and stays open until the amendment is written, when the Source Update is built.
- The code still holds the earlier features, and the rule catalog describes it as built. Code and documents disagree until OI-76 is decided and carried out.
