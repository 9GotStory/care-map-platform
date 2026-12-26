---
status: accepted
---

# The Incident Map shows Risk Areas and where to move people, and counts two groups

**Amends ADR-0044 and ADR-0046.**

**Amended by ADR-0048 (2026-12-26):** District Health Office Staff draw the Risk Areas and enter the Evacuation Places, not each Service Unit, and only they draw a Temporary Area; staff may add a person the source does not list; the villages an area concerns are confirmed by its drawer; and the points marked as proposed below are settled there. The text below records the original decision.

ADR-0046 made Care Map a map to look at when something happens, and left the way of working to be found. On 2026-12-26 the Product Owner chose it: talk the details through first, then decide. In that conversation the Product Owner described what the map has to answer. Staff go from the district down to a subdistrict, a village and a house or a point; they look at the area that is affected; and they need to know where people must move to, who moves first, how many people are in the area and how many of them are vulnerable or at risk. ADR-0046 answers the first of these and not the rest.

## Decision

Each point is marked **(PO)** where the Product Owner decided it on 2026-12-26, and **(proposed)** where it is the drafter's way of carrying that decision out.

### What the map shows

- **(PO)** Warnings come from outside Care Map: notices of other agencies, messages between staff. Staff then open the map. Care Map receives no warning and sends none.
- **(PO)** Staff go from the whole district to a subdistrict, a village, and a house or a point. A village is chosen from a list under its subdistrict and has no outline on the map: neither source gives one. Choosing a village moves the map to its located houses.
- **(PO)** The map has a real background on which roads and rivers can be seen. Which provider supplies it is still to choose (OI-35).
- **(PO)** The map opens on the whole district with its `Risk Areas`, its `Evacuation Places` and the located houses of the `Vulnerable Group`. The houses of the `At-Risk Group` are one action away.
- **(PO)** An area is chosen in three ways: a `Risk Area`, a `Temporary Area`, or a village from the list.
- **(PO)** For the chosen area the map gives four counts: everyone, the `Vulnerable Group` inside it, the `At-Risk Group` inside it, and the people of those two groups in the same villages whose house has no location. Beside them it lists the people in `Moving Order`, each with their telephone, address and `Three Doctors`, and it shows the area's `Evacuation Places` with their contacts.
- **(PO)** All of it is looking. As ADR-0046 decided, there is no declared event, no status of a person or of a place, and no closing.

### Two groups

- **(PO)** The `Vulnerable Group` is everyone the source states as bed-bound or home-bound, at any age.
- **(PO)** The `At-Risk Group` is the elderly, aged 60 and over, and young children, aged 0 to 5, by the Ministry's age groups. **(proposed)** Someone who is in the `Vulnerable Group` is counted there and not a second time.
- **(PO)** No chronic disease puts anyone in either group. A `Chronic Disease Group` is something staff may choose people by, and nothing more.
- **(PO)** Care Map has nowhere to mark someone as bed-bound or home-bound. A person the source does not mark is corrected in the source and arrives with the next `Source Update`.
- **(PO)** The `Moving Order` is: bed-bound, then home-bound, then the `At-Risk Group`, then everyone else.

### What staff record

ADR-0046 let staff record one thing. They now record three, all in ordinary times and none of them a step in an incident.

- **(PO)** The location of a `Dwelling`, as before. Only the houses of the two groups are sought out, and those nearest the `Risk Areas` and of the higher risk come first. **(proposed)** Nothing stops staff locating any other house.
- **(PO)** `Risk Areas`. A `Service Unit` draws the Risk Areas of its own `Service Area` ahead of time, as a circle, a rectangle or a shape drawn by hand, and gives each a name, the kind of hazard (flood, landslide, wildfire or other) and a note. It changes or removes them whenever it needs to, and nobody approves them. The `District Health Office` sees those of the whole district.
- **(PO)** `Evacuation Places`. The same unit enters the places people are moved to: a name, where it stands, the name and telephone of someone to contact, and a note such as how many it takes. Each Risk Area names one `Starting Place` and one or more `Emergency Places`, for when the Starting Place is itself under water. One place may serve several Risk Areas. The map always shows both, and staff decide on the ground which to use: Care Map does not record that a place is flooded, open or full.
- **(PO)** A `Temporary Area` is drawn on the map during an incident, where no Risk Area was drawn beforehand, to see who is inside. It is not saved.

### How people are counted

- **(PO)** Inside an area the two groups are counted by where their house actually stands. Everyone else is counted by village, from the addresses the source states, which needs no location.
- **(PO)** A person of the two groups whose house has no location is inside no area. They are counted by village and said separately, so that an area never looks emptier than it is.
- **(proposed)** With no village outline, the villages an area is taken to concern are those that have a located house inside it. This is to be settled when the screen is designed (OI-78).

### What is copied from the two sources

There are two sources and no other for now **(PO)**: the Ministry's population system, which staff call 3 หมอ, for people; and ThaiPHC, for subdistricts, villages, the `Service Unit` responsible for each village, and now the `Health Volunteers`.

- **(PO)** Of a person: the source's own number for the record, the national ID, title and name, sex, date of birth, telephone, address, `Service Unit`, the names and telephones of the `Three Doctors`, the national ID of the `Health Volunteer` named for them, the `Dependency Level` and the `Chronic Disease Groups`.
- **(PO)** Of a `Health Volunteer` in ThaiPHC: the national ID, name, telephone, village, `Service Unit` and whether they are serving. Nothing else of theirs is copied: no bank account, blood type, marital status, spouse or children, occupation, education or training.
- **(PO)** A national ID is kept because it is the key: it recognises the same person at each `Source Update`, and it ties the volunteer named for a person to the same volunteer in ThaiPHC. **(proposed)** No screen of the Incident Map shows one, and a volunteer's is shown nowhere.
- **(proposed)** The volunteers of a village are shown with the village, from ThaiPHC. The volunteer of a person is shown with the person, from the person's own record.

## What this changes

| ADR | What changes |
|---|---|
| 0046 | **Amended.** Staff record three things, not one. The map opens on the `Vulnerable Group`, not on a choice by disease group and age band. An area is a `Risk Area`, a `Temporary Area` or a village. The limit ADR-0046 stated for a younger bed-bound person is restated below. Everything else stands: no event, no status, no step, and nothing built is removed (OI-76). |
| 0044 | **Amended.** The `Health Volunteers` of ThaiPHC join what the `Source Update` copies, with the fields above. A person's sex and date of birth and the volunteer's national ID are among the facts copied. |

## Considered Options

- **Count everyone by the real position of their house:** Rejected by the Product Owner. It needs every house in the district located, for some 32,700 people.
- **Count everyone by village only:** Rejected by the Product Owner. It counts the vulnerable who live far from the hazard with those beside it.
- **Put people with a chronic disease in the At-Risk Group:** Rejected by the Product Owner.
- **Let staff mark someone as bed-bound in Care Map:** Not chosen. It is a second place to keep a fact the source owns.
- **Record which Evacuation Place is in use or under water:** Not chosen. It needs someone to keep it true during the incident, which is the step ADR-0046 removed.
- **Copy everything ThaiPHC holds about a volunteer:** Not chosen. The map uses a name, a telephone and a village, and each further field is personal data to answer for.

## Consequences

- The `At-Risk Group` is large: by age alone it is likely several thousand people. That figure is the drafter's estimate, not a count. Locating their houses is not finished in one pass, which is why it starts beside the Risk Areas. How far it has come is visible, village by village, as the people of the two groups with no location. The Operator counts the two groups, as totals, when the source can be read (OI-77).
- The source's form offers a care level of socially active, home-bound, bed-bound, or not stated or not elderly. Whether it accepts a level for someone who is not elderly has not been observed (OI-77). Until it has, a younger bed-bound person may not be in the `Vulnerable Group`, and nothing in Care Map can add them.
- Without a background map a Risk Area cannot be drawn where it belongs. The choice of a provider (OI-35) now comes before the Incident Map screen, and a background fetched from outside is an outside service under ADR-0031.
- A count of everyone depends on which villages an area is taken to concern. The proposed rule misses a village that has no located house inside the area (OI-78).
- **(proposed)** A Risk Area that reaches into another unit's `Service Area` shows its drawer the counts for the whole area and lists only the people that user reaches, as ADR-0009 requires.
- The name and telephone of the contact at an Evacuation Place are personal data that staff type. They belong in the registry's Processing Declaration (OI-68), and how long they are kept is part of OI-12. **(proposed)** A Risk Area and an Evacuation Place stay until the unit removes them.
- Matching a person's volunteer to ThaiPHC by national ID shows who a volunteer looks after and gives the telephone ThaiPHC holds. Where the two sources disagree, each is shown as its source states it.
- Children aged 0 to 5 are now chosen by age. Nothing more is held about them than the source states.
- Everything ADR-0044 and ADR-0046 require before real data still holds: the Real-Data Gate, the Operator and no AI agent for any record of a real person, and both sources in the External Service Registry.
- The Spec of the Incident Map, `9GotStory/care-map#352`, is rewritten to this record. Nothing is built by it.
