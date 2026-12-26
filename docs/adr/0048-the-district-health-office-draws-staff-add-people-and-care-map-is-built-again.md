---
status: accepted
---

# The District Health Office draws the areas, staff add people the source does not list, and Care Map is built again from the starter template

**Amends ADR-0036, ADR-0044, ADR-0046 and ADR-0047.**

**Amended by ADR-0049 (2026-12-26):** the plan of the rebuild left open here (OI-80) is that record; and the national ID of an Added Person is kept as any other is, as a plain number that no screen shows, not protected under ADR-0022. The text below records the original decision.

ADR-0047 was accepted on 2026-12-26. The same day the Product Owner asked what was still missing, and answered the questions that followed. Three of the answers reverse what ADR-0046 and ADR-0047 say: who draws on the map, whether a person can be added in Care Map, and what becomes of everything built so far.

## Decision

Each point is marked **(PO)** where the Product Owner decided it on 2026-12-26, and **(proposed)** where it is the drafter's way of carrying that decision out.

### Who draws

- **(PO)** Only `District Health Office Staff` draw on the map: the `Risk Areas`, ahead of time, and a `Temporary Area`, during an incident, each as a circle, a rectangle or a shape drawn by hand. A `Service Unit` draws none. The Product Owner's reason is the limits of the data: a `Service Area` is a list of villages with no outline, so Care Map cannot tell whether a shape lies inside one, and a shape a unit draws would take in people of another unit. The office already sees the whole district.
- **(PO)** A Service Unit tells the office where its area is at risk outside Care Map. There is no step in Care Map to propose or approve an area.
- **(PO)** District Health Office Staff enter the `Evacuation Places` and tie the `Starting Place` and the `Emergency Places` to each Risk Area.
- **(PO)** `Service Unit Staff` still use the map. They see every Risk Area and every Evacuation Place of the district, choose a village of their own Service Area to get its counts and its list, open a Risk Area and see only the people they reach, which the screen says, and set the location of houses.
- **(PO)** The villages an area concerns are confirmed by whoever draws it. Care Map proposes them from the located houses inside the area, and the drawer adds or takes away. The count of everyone is the people of those villages. Choosing from the list a village with no located house moves the map to its subdistrict and says that no house is located.
- **(PO)** A Risk Area and an Evacuation Place stay until the office removes them.

### People the source does not list

- **(PO)** Staff may add a person the source does not list in the district: an `Added Person`. There are two kinds, and each is a badge the person always carries: `Unlisted` (นอกทะเบียน), who lives in the district and whom the source does not list; and `From Outside the District` (นอกเขตอำเภอ), who is registered at an address outside the district and is staying in it. An Added Person is counted and listed with everyone else.
- **(PO)** Whoever adds the person chooses the village where they stay, which gives the Service Unit responsible, and states the name, sex, date of birth, telephone, house and `Dependency Level`. The house is one the village already has or a house number typed. A national ID is asked for and not required.
- **(PO)** Staff of a Service Unit add someone staying in its Service Area, and District Health Office Staff anywhere in the district. Whoever may add may change or remove, and nobody approves it. Who added the person and when is recorded.
- **(PO)** When the source lists someone with the same national ID in the district, that `Population Record` takes the Added Person's place and the badge goes. An Added Person with no national ID stays until staff remove them.
- **(PO)** For a person the source lists, nothing is typed in Care Map: not that they are pregnant, have a disability or depend on a medical device, and not that they are bed-bound. What the source has wrong is corrected in the source, as ADR-0047 decided.
- **(proposed)** The national ID of an Added Person is protected and shown as any other is (ADR-0022). The location of their house stays when the source's record takes their place.

### Smaller points

- **(PO)** Four points ADR-0047 marked as proposed are accepted: age is counted on the day of looking; someone in the `Vulnerable Group` is not counted again in the `At-Risk Group`; a village's `Health Volunteers` are shown from ThaiPHC and a person's own from the person's record; and no screen of the Incident Map shows a national ID.
- **(PO)** The list of one area can be printed: its people in `Moving Order` with their telephone, address and `Three Doctors`, and its Evacuation Places. A user prints only the people they reach. The paper says who printed it and when, and the printing is in the `Audit Log`. There is no way to use the map without a connection. Printing is built after the map works.
- **(PO)** How late a change at the source may show: the source's list is read every night; the forms of people who are new, whose row in the list changed, or who are in the Vulnerable Group are read again every night; everyone else's within seven days. **(proposed)** Seven days is the drafter's figure. The source gives a person's date of birth, address and Dependency Level only one person at a time, so for a district of some 32,700 people this is roughly 4,700 forms a night, and whether the source bears it has not been measured (OI-79).

### Care Map is built again

- **(PO)** Everything built in this repository is removed: registration, memberships and assessments, the Care Network, the work queues, the Flood Module and the PM2.5 Module, and with them sign-in, accounts, permissions, the Audit Log and every table. The Product Owner's reason is a data design made for the Incident Map. This answers OI-76.
- **(PO)** Care Map starts again from the starter template, `9GotStory/react-cf-d1-starter-template`, as it stands when the work begins. On 2026-12-26 its `main` was at `f6c5b6e`.
- **(PO)** It stays in this repository. The last commit of the earlier code is tagged, and one pull request replaces the contents with the template. The earlier code stays in the git history.
- **(PO)** What is carried over is the decisions about the product: the Incident Map's terms in `GLOSSARY.md`, `PRODUCT.md`, ADR-0046, ADR-0047 and this record; and the rules that protect people's data: `Synthetic Data` only (ADR-0018), the `Real-Data Gate` (ADR-0034), and no AI agent on any record of a real person (ADR-0026, ADR-0044). Every other technical decision moves to `docs/archive/` at the replacement and is decided again in the new plan (OI-80).
- **(PO)** The order is: this record first; then the plan, in a new session; then the removal and the replacement, when the plan is settled and the Product Owner instructs. Until then nothing is removed, `pnpm verify` holds as it does today, and nothing is built.

## What this changes

| ADR | What changes |
|---|---|
| 0047 | **Amended.** District Health Office Staff draw the Risk Areas and enter the Evacuation Places, not each Service Unit. Only they draw a Temporary Area. Staff may add a person the source does not list. The villages an area concerns are confirmed by its drawer (OI-78). The points it marked as proposed are settled as above. |
| 0046 | **Amended.** What was built before is removed, all of it, where ADR-0046 left it standing until OI-76. Staff record one thing more: an Added Person. There is still no declared event, no status of a person or a place, and no step in an incident. |
| 0044 | **Amended.** The `Population Copy` stands, and is still never edited in Care Map. Beside it Care Map holds the people staff add, who are not part of the copy. |
| 0036 | **Amended.** The repository and the Split Repository Contract stand. Its contents start again from a later state of the same template. |

The technical decisions in force today (among them ADR-0009, ADR-0012 to ADR-0016, ADR-0020, ADR-0022, ADR-0027, ADR-0029 to ADR-0031) govern the code as it stands until the replacement. None of them is reversed by this record; each is taken up again in the plan.

## Considered Options

- **Each Service Unit draws the Risk Areas of its own area (ADR-0047):** Reversed by the Product Owner, for the limits of the data stated above.
- **A unit sees the names of another unit's people inside an area it opens:** Not needed once only the office draws.
- **Take people from the source only (ADR-0044, ADR-0047):** Reversed by the Product Owner. People live in the district whom the source does not list there.
- **Let staff add a fact to a person the source lists:** Not chosen. The same fact would be kept in two places and could disagree.
- **Hide the earlier screens and keep the code:** The drafter's recommendation. The Product Owner chose to remove.
- **Remove the earlier features and keep sign-in, accounts, permissions and the Audit Log:** The drafter's recommendation. The Product Owner chose to remove everything and plan again on the template.
- **Start in a third repository:** Not chosen. The name, the settings and the links from the tracker stay as they are.
- **A way to use the map without a connection:** Not chosen. A printed list serves when there is no signal.

## Consequences

- Sign-in, accounts, permissions and the Audit Log are built again, and the tests that cover today's code go with it. Until they are rebuilt nothing in the new code protects a person's data, which the rule of Synthetic Data only already requires it never to hold.
- The template has moved since this repository began from it: a later Hono, `cloudflare.config.ts` and the cf CLI, and workflows that deploy to staging and production. Those workflows disagree with the rule that nothing is deployed from this repository (ADR-0034, ADR-0036). Which holds is part of the plan (OI-80).
- `AGENTS.md`, `CODING_STANDARDS.md`, `docs/agent-workflow.md`, `DESIGN.md` and the rule catalog describe the code as it stands. What becomes of each is part of the plan (OI-80).
- The office does all the drawing and entering, and depends on the units to tell it where the hazards and the places are.
- An Added Person is personal data that staff type. It belongs in the registry's Processing Declaration (OI-68), and how long it is kept is part of OI-12. Nothing reminds staff to remove a person from outside the district who has gone home. A person added without a national ID whom the source later lists appears twice until staff remove one.
- The Dependency Level of an Added Person is the one care level Care Map holds on staff's word and not the source's.
- A printed list leaves the system. The Audit Log says who printed it, and nothing follows the paper after that.
- Someone the source newly marks as bed-bound may be missing from the Vulnerable Group for up to seven days. The map says how old each person's facts are.
- Someone the source lists and does not mark is still not in either group: a pregnant woman, a person with a disability, a person who depends on a medical device. This limit is stated on purpose.
- The Spec of the Incident Map, `9GotStory/care-map#352`, is rewritten to this record. Nothing is built or removed by it.
