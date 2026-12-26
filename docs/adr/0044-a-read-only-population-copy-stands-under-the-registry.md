---
status: accepted
---

# A read-only Population Copy from the public-health source stands under the registry, and Care Map records only what the source lacks

**Amended by ADR-0051 (2026-12-26):** the Operator may connect Care Map to the sources on their own machine before the Real-Data Gate, and an AI agent may read a record once OI-86 is closed.

**Amends ADR-0001, 0002, 0003, 0004, 0005, 0006, 0007, 0008, 0009, 0011, 0012, 0014, 0022, 0023, 0024, 0026, 0029, 0030, 0032, 0033 and 0035.**

**Amended by ADR-0046 (2026-12-25):** Care Map's product is the Incident Map. The Population Copy, the Source Update, who reaches whom and the location on the Dwelling stand; memberships, Staff Confirmation, the work lists and the other steps below are not built. The text below records the original decision.

**Amended by ADR-0048 (2026-12-26):** beside the Population Copy, which is still never edited, Care Map holds the people staff add because the source does not list them in the district.

**Amended by ADR-0047 (2026-12-26):** the Health Volunteers of ThaiPHC join what the Source Update copies, and a person's sex, date of birth and the national ID of the volunteer named for them are among the facts copied.

Care Map was built to register people itself. The Ministry of Public Health already keeps a list of the district's people, about 32,700 of every age, with addresses, service units, chronic disease groups, the `Three Doctors` of each person and the dependency level of the elderly. A second registration would enter the same people twice, and the two would drift apart. That data has no location of the house, no medical devices, no way a person can be moved and no caregiver at home. Those are what a flood or a power cut makes urgent. Whether the list is everyone who lives in the district is not yet known (OI-61).

On 2026-12-25 the Product Owner decided that people come from the public-health source and that Care Map never edits what the source states, and accepted every point below.

"The source" here means two systems of the Ministry: its population system, for people, and ThaiPHC, for villages, units and `Service Areas`.

## Decision

### Two layers

- Care Map holds a `Population Copy`: one `Population Record` for every person the source lists in the district. A `Source Update` renews it one way. Care Map never writes to the source, and no screen edits a Population Record. A mistake is corrected in the source and arrives with the next update.
- The `Vulnerable Person Registry` stays what ADR-0001 made it: the people Care Map tracks because of vulnerability. A `Person` is someone in the Population Copy who holds, or has held, a membership or an `Emergency Enrollment`. The `Person ID` is given when the first of these begins, and stays Care Map's key for the Person; the national ID is not the key (ADR-0006). The registry owns the Population Copy (ADR-0014).
- A membership begins in two ways: the source states a fact that defines a `Vulnerability Group`, or staff add one for someone in the Population Copy they can reach. A person the source does not list is added in the source first.
- The registry starts with four groups. This answers OI-27 for the Product Owner; the health officer's part in it stands.
  - Bed-bound and home-bound follow the level Care Map uses: the one staff confirmed, or with no confirmation the one the source states.
  - `Home Medical Device Dependent` begins when staff record a `Medical Device Dependency`.
  - `Individual Follow-up Need` begins only when staff confirm that a health condition needs following one by one, as for a young child with asthma (ADR-0024).
- The source's `Chronic Disease Groups` are shown, and staff can search by them. They start no membership by themselves.
- Staff find anyone they can reach, Person or not. Lists, maps and Modules work on `Active` Persons.

### What Care Map records

Care Map records for a Person only what the source does not hold: where the house stands, `Medical Device Dependency`, chronic diseases the source does not state, the caregivers at home, how the person can be moved, and everything a Module records. For each answer staff give, "none" is kept apart from "not asked".

The `Three Doctors`, the `Health Volunteer` among them, come from the source with their contact numbers and are read-only. Care Map no longer records Health Volunteers, and does not keep a Health Volunteer's national ID.

A `Staff Confirmation` is what staff state from what they know at first hand: a `Dependency Level` chosen directly or worked out by an `ADL Assessment`, a disease, a death or a move out of the district. An update never overwrites one. Where the source and a confirmation differ:

- both are shown apart, the confirmation with who made it and when;
- Care Map uses the latest confirmation; with none, it uses what the source states;
- when the source's value changes after the confirmation, the fact is marked `Recheck` and listed for staff until they confirm again. This is not `Data Quality Review`: the confirmation keeps applying meanwhile;
- staff add diseases and never remove one the source states.

A death or a move out that staff confirm is the `Deceased` and `Moved Out` of ADR-0008. It takes effect at once and holds against later updates, and the page says to correct the source as well. A confirmed death ends what ADR-0008 says it ends, the `Care Responsibility` included, whatever unit the source goes on stating.

### Entering and leaving the registry

- A membership ends when the fact Care Map uses no longer fits its group. A Person with no membership left becomes `Inactive` without a review. `Registration Review` is removed.
- Staff who added the wrong person mark that Person `Registered in Error`, with a reason. It is not counted. If the source later states a fact that would begin a membership for that Person, the District Health Office is told, and reverses the mark or leaves it.
- Care Map joins no two records. `Person Merge`, `Duplicate Detection` and the `Canonical Person ID` are removed. Two Population Records with one national ID are both kept as the source states them, listed for the District Health Office and corrected in the source.

### The house

- The location stays on the `Dwelling`, shared by the people who live there (ADR-0004). Dwellings and `Residences` are Care Map's own records.
- Care Map makes the Dwelling from the source's address when someone becomes a Person; staff type no address. Persons with the same house number, village and subdistrict share one Dwelling, and staff can separate them. A Person whose address has no house number gets a Dwelling of their own. So does a Person arriving at an address that staff have already separated, marked Recheck.
- Staff set the location with the phone at the house or by a pin on the map. Care Map does not rank one above the other: a Dwelling has a location or has none. Who set it, when and in which way is kept in its history.
- When the address changes in the source, the location is kept and the Residence is marked Recheck. Staff then say what happened: the person moved, which is a `Relocation` to the Dwelling of the new address; or the person still lives there, and the page says that the source's address differs. Or the source corrected an address that was wrong, which is a `Dwelling Correction`. An update performs none of these.

### Who reaches whom

- `Service Unit Staff` reach the people whose unit, as the source states it, is theirs, and the people living in their unit's `Service Area`. `District Health Office Staff` reach the whole district. Both record Care Map's own facts for the people they reach, and each change says who made it and when. Health Volunteers have no account.
- The `Primary Responsible Unit` of a Person is the unit the source states. Care Map no longer assigns it: `Transfer` and its requests are removed. The Service Area comes from ThaiPHC.
- The District Health Office may name a `Supporting Care Unit` for one Person, as for a hospital that follows home oxygen outside its own area. That unit then reaches that Person.
- Someone for whom the source states no unit, in a village that lies in no Service Area, is reached by the District Health Office only. A Person in that position is `Unassigned` and listed as such, so that nobody appears looked after who is not (ADR-0007).

### When the source changes

- The national ID is kept, protected as ADR-0022 requires.
- A Population Record is recognised from one update to the next by the source's own number for the person, kept as its `Source Record`. Where that number is new, a national ID that passes its check recognises the person. Where neither does, the record is new.
- A national ID that fails its check, or that two records share, is kept as the source states it and recognises nobody.
- Someone that a reading of the source's whole list no longer finds is marked `Not in Source`, with the date. That is a condition of the Population Record, not a `Registration Status`. A Person so marked leaves the ordinary lists. Only a reading that reached the end of the list without error marks anyone, and the whole list is read every day.
- A Person who is Not in Source stays on the lists of an open `Flood Event` and of any open `Module Enrollment`, with the mark, until it closes. One marked before a Flood Event is declared appears on its list with the mark too, so that a doubt about the source never removes anyone from a rescue list.
- Someone found again loses the mark and returns with what Care Map recorded.
- When a reading finds more people gone than a set share of the district, 5% to begin with, nobody is marked and the District Health Office checks first. The same holds when every person of one village is gone.
- Someone Care Map cannot recognise returns as a new Population Record and is not joined automatically. The District Health Office may tie the earlier Person to the new record after checking, a `Record Relink`; the Person ID does not change. If the new record has meanwhile become a Person, the District Health Office says which Person continues and marks the other Registered in Error; nothing passes from one to the other automatically, and staff record again what should be kept. A Record Relink removes the Not in Source mark and the retention period it started, and can be undone.

### Floods and PM2.5

These are the Product Owner's direction for the criteria the health officer approves under OI-25 and OI-26. They are not that approval.

- Every Person who holds a membership meets `Flood Eligibility`.
- During a `Flood Event`, staff may enrol at once someone the source lists who holds no membership, by `Emergency Enrollment`. That makes them a Person, `Active` while the enrollment is open. When the event closes, staff confirm a membership or the Person becomes Inactive.
- Someone who needs help in a flood and is not in the source is recorded in that Flood Event only, as an `Event Outsider`. The record belongs to the Flood Module and refers to no Person. It closes with the event and is kept and disposed of with the event's own records, not deleted when the event closes.
- The PM2.5 Module's `Enrollment Criteria` admit a Person who depends on oxygen or a ventilator at home, or who has a chronic lung, respiratory or cardiovascular disease, whether the source states it or staff added it. Enrolling stays a step staff take.

### Keeping and disposing

- A Population Record is kept while the source lists it.
- A Population Record that never became a Person and is Not in Source is permanently deleted, automatically, after a short period. This is a second exception to ADR-0011, which lets nothing be disposed of until a person approves; the first is ADR-0037. Such a record holds nothing Care Map recorded.
- For a Person, the retention period of what Care Map recorded starts when the Person becomes Not in Source, when a death is confirmed, or when the Person leaves `Active` status, as by a move out of the district. The last two are `Retention Triggers` already and count even while the source still lists the person. For a Person kept on the lists of an open event or enrollment, the period starts when that closes. Disposition then follows ADR-0011 unchanged.
- After a Person's data has been disposed of, the Population Record stays as the source states it and carries a mark that Care Map closed that Person. The source's facts then begin no membership for it again. Staff still may, which begins a new Person: a Person ID is never reused.
- Each Source Update records a `Population Count`. It is kept, so that deleting records later changes no past total. A total small enough to point to one person is shown only to staff who reach that person.
- Every period is fixed at `Legal and Privacy Approval` (OI-12).

### How the data arrives

- Care Map retrieves the data itself from the source, and depends on no other system the office has built. `3doctor-dashboard` and `thaiphc-portal` show how the source answers; they are not called.
- It signs in to the source with the accounts the office already uses there, an ID and a password, kept as secrets of the Worker.
- The source's list is read whole every day. The form of each person, which holds the detail, is read again within two weeks, and every day for an Active Person.
- A Source Update is a third way in beside the screens and `Import Profiles` (ADR-0033). It has a declared source, allowed fields and `Processing Purpose`, takes only master data and people within the `Geographic Scope` (ADR-0043), and runs in steps that can stop and continue. It writes the Population Copy and master data. What follows for a Person (a membership beginning or ending, a Dwelling made, the Not in Source mark) is done by the registry under its own rules.
- Those changes to a Person carry a `Domain Event` and an `Audit Log` entry like any other, with the update as the actor (ADR-0029). The copying itself is audited once for each Source Update, with its outcome and its Population Count, and not once for each record. This is an exception to ADR-0029, where audit events are never reduced "to save quota": an entry for each record would write tens of thousands of rows at every update. Staff looking at any Population Record is recorded as for a Person.
- The reader sits behind a port (ADR-0012), so that a direct interface can replace it.

## What this replaces

| ADR | What changes |
|---|---|
| 0001 | **Reversed in part.** It rejected holding the district population; the Population Copy holds everyone the source lists. The registry stays the people with a membership. Legacy data no longer "seeds the registry". |
| 0002 | A membership may begin from a fact the source states. |
| 0003 | The `Care Network` keeps the caregivers staff record. Health Volunteers come from the source. |
| 0004 | **Reversed in part.** A Dwelling has no "verified" state. Persons whose source address is one house share a Dwelling from the start, where "matching house number or coordinates alone never merges two Dwellings". `Dwelling Merge` of two Dwellings that exist still needs a person. |
| 0005 | **Reversed in part.** A Dependency Level may come from the source or from staff with no ADL score, and a membership needs no assessment. Its migration rule that sends a person with no membership to `Registration Review` falls away. |
| 0006, 0022 | **Reversed in part.** Person Merge is removed. The national ID, which ADR-0006 kept from being "the person's key", is still not the key. It required "its check digit and a uniqueness constraint", and ADR-0022 a unique constraint on the blind index: the Population Copy keeps what the source states, so a number that fails its check or is stated twice is stored, and the constraint cannot cover it. |
| 0007 | **Reversed in large part.** It rejected "one unit per person that also drives access": the unit the source states now gives that unit's staff their reach. Where a person lives gives reach as well, through the Service Area, though it assigns no unit. `Care Responsibility` remains as the unit the source states and the Supporting Care Units the District Health Office names, and a Supporting Care Unit now reaches the Person. `Transfer` is removed. |
| 0008 | **Reversed in part.** `Inactive` "is not reached automatically" no longer holds. Absence from the source now takes a Person off the ordinary lists, without changing a Registration Status. `Registration Review` is removed; `Registered in Error`, `Moved Out` and `Deceased` stay. |
| 0009 | A unit's reach is the people of its unit and of its Service Area, both from the source, and the Persons it supports. |
| 0011 | Three additions: Not in Source as a retention trigger for a Person; automatic deletion of a Population Record that never became a Person and is Not in Source; a mark left on the Population Record after disposition. |
| 0012, 0030 | A machine outside Cloudflare starts each step of an update. |
| 0014 | The registry owns the Population Copy. Its mentions of Person Merge fall away. |
| 0023 | `Emergency Enrollment` "admits people not previously assessed or enrolled". It now also makes a Person of someone the source lists who holds no membership. Someone the source does not list is an Event Outsider, a Flood record that refers to no Person. |
| 0024 | The fourth group keeps the case it would not leave out, a young child with asthma. |
| 0026 | The legacy file gives only what Care Map records, matched to Population Records by national ID. It no longer supplies the people. |
| 0029 | The copying is audited once for each Source Update, not once for each record. |
| 0032 | Master data is copied from the source and is read-only in Care Map. |
| 0033 | **Reversed in part.** "Direct integration with external health systems: Not in V1" no longer holds, and there are three ways in. |
| 0035 | The risk acceptance is extended to the Population Copy and to the source's passwords held as Worker secrets. |

Rules this decision touches, each with what becomes of it, in `docs/architecture/rule-catalog.md`: BEH-002, BEH-015, BEH-018, BEH-019, BEH-020, BEH-034, BEH-059, BEH-060, BEH-064 and DEC-022. Open items answered or reworded, in `docs/architecture/open-items.md`: OI-12, OI-22, OI-23, OI-25, OI-26, OI-27, OI-47, OI-51 and OI-52, with any other that speaks of what is removed. `PRODUCT.md`, `docs/architecture/overview.md` and the design briefs follow (OI-75).

GLOSSARY.md changes with it. Added: `Source`, `Population Copy`, `Population Record`, `Source Update`, `Not in Source`, `Population Count`, `Staff Confirmation`, `Recheck`, `Chronic Disease Group`, `Movement Need`, `Three Doctors`, `Home Medical Device Dependent`, `Individual Follow-up Need`, `Record Relink`, `Event Outsider`. Removed: `Duplicate Detection`, `Person Merge`, `Canonical Person ID`, `Transfer`, `Registration Review`. Redefined where they speak of registering, assigning or verifying.

## Considered Options

- **Keep registering people in Care Map:** Rejected by the Product Owner. Adding to the data the health service already keeps is better than a new registry.
- **Copy only the home-bound and bed-bound:** Rejected by the Product Owner. The level is recorded for the elderly, so a younger bed-bound person would not be found.
- **Build this inside `3doctor-dashboard`, or take the data it has already retrieved:** Rejected by the Product Owner. Care Map reads the source itself.
- **Let units search the whole district:** Rejected by the Product Owner.
- **Let the source's disease groups start a membership:** Rejected. It would bring thousands of people into the registry whom nobody follows one by one, which ADR-0024 rejected.
- **Give every Population Record a Person ID, events and an Audit Log entry at each update:** Rejected. It would write several rows for each of 32,700 people at every update.

## Consequences

Approvals before any real data

- **Care Map connects to the source only after the Real-Data Gate** (ADR-0034). A trial of Care Map against the real source is processing real personal data. The `Operator` runs it, and no record of a real person passes through an AI agent (ADR-0026).
- What must be known about the source earlier (OI-61 to OI-65) the Operator establishes from the office's own access to the source, outside Care Map, as totals and observations and never a person's record.
- ADR-0035 is revisited "before the platform holds data beyond what ADR-0001 to ADR-0034 describe". On 2026-12-25 the Product Owner extended its risk acceptance to the Population Copy and to the source's passwords held as Worker secrets.
- The registry's `Processing Declaration` gets a new version and a `Purpose and Legal Basis Review`, which ADR-0024 requires for lists of people with chronic disease. Until it is approved the registry is `Awaiting Re-approval` (ADR-0040).
- The `Privacy Notice` and `Data Subject Requests` of ADR-0010 concern everyone whose data Care Map holds. That is now everyone in the Population Copy and every Event Outsider, not only Persons.
- The source enters the `External Service Registry` with the office's right to call it, before anything connects (ADR-0031, rule DEC-019).
- Until then, development uses a synthetic copy of the source, of the same size.

Operation

- The source accepts connections from Thailand only, and a scheduled job of the Worker does not always run there. A machine in Thailand therefore starts each step. It holds no source password and no personal data: both stay in the Worker. It is a second place to keep running, which ADR-0012 and ADR-0030 avoided. It is not a user, and rule BEH-025 refuses a caller with no approved User Account: how it proves itself to Care Map, and who holds its credential and the source's passwords, is decided before the Source Update is built (OI-73).
- A full update opens about 32,700 forms, beside the one `3doctor-dashboard` makes. The two run at different hours.
- The source is read from web pages. When they change, updates stop until the reader is repaired. Care Map works on the last copy and says how old it is.
- The free tier allows 100,000 written rows and 5 million read rows a day (ADR-0030). The first copy takes several days. This is measured on the synthetic copy before real data. If it does not fit, ADR-0030 is revisited; nothing is upgraded silently.

What is removed

- Registration, identity correction, Person Merge, assignment and Transfer, some already delivered (9GotStory/care-map#12, 9GotStory/care-map#59). They are taken out in work of their own, after the new registry page works. Only Synthetic Data was ever held, so no data migration is needed.
- The legacy Care Map's locations, about 350, come in as ordinary locations once their people are Persons. Where two of them fall on one Dwelling, neither is chosen automatically (ADR-0026). A legacy person in no group is listed for staff to confirm.

Sign-in

- The Product Owner means to replace Cloudflare Access with a Google sign-in that Care Map runs, because the district's accounts would pass the 50 users the free tier allows. That is ADR-0045, which stays proposed until a trial. Until it is accepted, ADR-0020 is in force, and nothing here depends on the change.

## Open items

What this decision leaves open is in `docs/architecture/open-items.md`:

- OI-60: whether a disease alone should ever start a membership.
- OI-61 to OI-65: whether the source lists everyone in the district, names a unit for every village, states a death or a move out, keeps its number for a person, and is filled in completely.
- OI-66 and OI-67: whether a step started from Thailand always leaves from there, and the update's cost against the free tier.
- OI-68: the registry's new Processing Declaration.
- OI-73: how the machine that starts a Source Update proves itself.
- OI-74: cases this decision does not settle, for the Spec.
- OI-75: the documents that still describe the earlier model.
