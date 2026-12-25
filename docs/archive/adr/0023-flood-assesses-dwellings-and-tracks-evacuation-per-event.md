---
status: accepted
---

# Flood assesses dwellings, calculates priority per person, and records evacuation within declared events

**Amended by ADR-0044 (2026-12-25):** Emergency Enrollment may make a Person of someone the source lists, and someone it does not list is an Event Outsider, recorded in the Flood Event only. The text below records the original decision.

**Set aside by ADR-0046 (2026-12-25):** Care Map's product is the Incident Map, and Flood Events and Evacuation Status are not part of it now. The decision is not reversed; what is built of it stays until OI-76 is decided.

The legacy system has one hand-entered `risk_level` per patient with four values that are two different things: ปลอดภัย / เฝ้าระวัง / เสี่ยงสูง are standing levels of risk, while อพยพด่วน is an operational status during a flood. Two people in the same house can carry different levels although the water reaches the same house. Evacuation urgency is computed inside a screen component, and there is no flood event at all: "emergency mode" is a circle the user draws, never saved, so afterwards nobody can say who was evacuated or when. The Flood `Module` separates three things the legacy value merged.

- `Flood Exposure Assessment` is made for a `Dwelling`, as dated history with assessor, source and criteria version. It describes the house's exposure in general and is separate from the situation in any one `Flood Event`.
- `Evacuation Priority` is calculated for each `Person` from health, dependency, medical devices, `Care Network` and the flood situation, under versioned criteria.
- `Evacuation Status` records progress for each Person within one `Flood Event`.

We assess at the dwelling because the water floods a house, not a person, so one assessment serves everyone living there and cannot contradict itself; urgency differs by person, so it is calculated separately.

## Considered Options

- **Keep one risk level per person:** Rejected because it merges exposure, urgency and operational status, and lets occupants of one house disagree.
- **Enrol everyone who is vulnerable, treating low exposure as a result:** Rejected because someone living on high ground would count as Flood workload (ADR-0002).
- **Treat a drawn search radius as the event:** Rejected because nothing is recorded and emergency access would have no boundary that can be checked.

## Consequences

Enrollment

- `Enrollment Criteria` combine `Vulnerability Membership`, `Medical Device Dependency` and the `Flood Exposure Assessment`. `Flood Eligibility`, `Module Enrollment` and assessment status are three separate things.
- A dwelling not yet assessed goes to the `Assessment Queue` and is never read as `Low Risk`.
- During a `Flood Event`, `Emergency Enrollment` admits people not previously assessed or enrolled, under set permissions and criteria.
- The Flood Module never changes a `Vulnerability Membership` or the `Health Profile` directly.
- A `Relocation` or `Dwelling Correction` leads to a review of the assessments concerned; past assessments are not overwritten.

Evacuation

- A `Priority Override` by an authorised person carries a reason and an audit trail and does not alter the calculated value.
- Evacuation is planned at dwelling level and its outcome tracked at person level. `Evacuation Plan`, destination and the history of operations are Flood Module data.

Flood Event

- A `Flood Event` has an event ID, area, period, status, declarer and change history, and is distinct from any search area or radius chosen on a map.
- Declaring a `Flood Event` does not grant `Emergency Access`; authorization follows ADR-0009 and ADR-0010.
- A `Historical Snapshot` keeps only what is needed to review operations afterwards, under a retention policy.
- After-the-event summaries are supported: how many needed evacuation, how many were evacuated, how many were unreachable, and how long it took.

Migration and validation

- A legacy `risk_level` is never converted automatically into a confirmed `Flood Exposure Assessment`.
- A legacy value of อพยพด่วน goes to `Data Quality Review`; it is not evidence that an evacuation took place.
- Risk criteria, priority order and enrollment conditions need sign-off from the person responsible before real use.
- Risk levels, score weights and formulas are not decided here.

Amendment (2026-12-09, Product Owner, during specification): a `Flood-Eligible` Person whose `Dwelling` is `Not Assessed` still appears on a `Flood Event` list, marked as not assessed and counted on its own, so that unknown exposure never removes anyone. The health officer confirms the `Enrollment Criteria` under OI-25.
