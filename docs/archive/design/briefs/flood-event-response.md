# Brief: Flood Event Response

Confirmed by the Product Owner on 2026-12-08 through `/impeccable shape`. Workflow level only: no visual direction, which belongs to the new `DESIGN.md` and the Product Owner's visual sign-off (ADR-0027). Terms in `code style` are defined in `GLOSSARY.md`; where this brief and an ADR differ, the ADR governs.

**Mode:** Operate. Users come to get a task done, under time pressure, possibly with poor signal and one hand free.

## 1. Job and audience

| User | Situation | Job |
|---|---|---|
| `District Health Office Staff` | At the office, on a desktop | Declare the `Flood Event`, set and adjust its area, follow progress across the district, resolve `Unassigned` people, close the event and review it. |
| `Service Unit Staff` | In the field, mainly on a phone | Work through the people their unit is responsible for inside the event area, in order of `Evacuation Priority`, and update each person's `Evacuation Status` themselves. |
| Rescue teams | No account | Receive a `Handoff Export`. |

## 2. Outcome

- **Minutes after declaration:** every unit can see who in its area must be moved first.
- **During the event:** the district office sees, by village and by unit, how many people are awaiting evacuation, evacuated, unreachable and not yet known.
- **After closing:** the summary required by ADR-0023: how many needed evacuation, how many were evacuated, how many were unreachable, and how long it took.
- **Product truths to keep:**
  - Unknown is never shown as safe.
  - `Unassigned` people inside the event area are surfaced to the district office.

## 3. Structural thesis (not visual)

- **The event is the container.** Everything done during a flood happens inside a named, declared event. While an event is open, everyone who opens the application sees it at once.
- **The priority-ordered list is the primary work surface, and the map is its companion view.** The map shows the same people in the same order with the same states, and selection is shared between the two.
  - On a phone the list comes first, with the map one tap away.
  - On a desktop the two sit side by side.
  - This reverses the map-first legacy design and was confirmed by the Product Owner.

## 4. Sequence

1. **Declare (`Event Coordinator`)**
   - Enter a name and start time, and choose subdistricts or villages within the `Geographic Scope`.
   - Before confirming, preview what the chosen area contains:
     - the number of people enrolled in Flood and their `Dwellings`;
     - the number of Dwellings still `Not Assessed`;
     - the number of `Unassigned` people;
     - the number of people with a `Medical Device Dependency`.
   - Confirming writes an audit event. Declaring grants nobody `Emergency Access`.
2. **Work the list (service unit)**
   - The list holds the people the unit is responsible for inside the event area, ordered by `Evacuation Priority`.
   - Each row shows:
     - name and village;
     - dwelling location;
     - priority, or "not yet calculable";
     - medical device dependency;
     - caregiver and contact;
     - planned `Evacuation Location`;
     - current status.
   - A status update takes a few taps. Every change records time, author and history.
3. **Priority Override.** Authorised people only, with a reason. The calculated value stays beside the override.
4. **Emergency Enrollment.** A person found who is not on the list can be added under the set permissions, and is sent to `Registration Review` after the event (decision 6).
5. **Handoff Export.** States the mission, the recipient and the reason. It carries only what the mission needs, and every export is recorded. Its fields are in decision 6.
6. **Coordinate (district office; adjusting the area needs the Event Coordinator)**
   - An overview by village and by unit, with each unit's last update time.
   - The `Unassigned` people inside the area.
   - Adjust the area. Widening it brings new people in. Narrowing it removes no status record already made.
7. **Close (Event Coordinator)**
   - Before closing, show plainly who is still awaiting evacuation or of unknown status, and require confirmation.
   - Once closed, the event is read-only except for a correction with a reason (decision 8).
8. **Review.** The after-event summary, keeping only the `Historical Snapshot` needed.

## 5. States and ranges

**Data ranges**
- The legacy registry holds about 350 people.
- An event list holds from zero to a few hundred people, typically tens per unit.
- An event area spans from one village to the whole district.

**States to keep visibly distinct for each person**
- Priority: calculated, not yet calculable, or overridden.
- Dwelling: assessed, or `Not Assessed` and waiting in the `Assessment Queue`.
- The person's `Evacuation Status`.
- No responsible unit (`Unassigned`).
- A Dwelling without coordinates stays on the list with a marker, even though it cannot be placed on the map.

**Empty area.** When an area has no enrolled people, say so, together with the number of Dwellings not yet assessed. Never "all safe".

**Connectivity**
- V1 is online only (ADR-0030).
- A failed save is stated plainly, and no update is lost silently.
- The fallback is a `Handoff Export` prepared for staff to work from.

**Audit fails closed.** If the audit event cannot be written, the update does not succeed (ADR-0029), and the interface must handle that case.

**Permissions**
- People outside the user's permissions do not appear at all.
- Helping a person outside one's own unit goes through `Emergency Access`, with a stated reason.

## 6. Interaction intent

- **Phone:** large targets and one-handed use. A status can be updated from the list without typing, except for the reason behind "unreachable" and behind an override.
- **District office desktop:** an overview of villages by status, the list and the map.
- **Distinct appearance:** priority, evacuation status and data-quality status must look different from one another, and colour is never the only signal (ADR-0027).
- **Language:** Thai throughout.

## 7. Decisions and open questions

### Decided through `/grill-with-docs` (Product Owner, 2026-12-08 and 2026-12-09)

| # | Decision |
|---|---|
| 1 | `Evacuation Status` has five values: not yet contacted, awaiting evacuation, evacuated (with the `Evacuation Location`), staying in place (with a reason: refused to move, or judged safe), and unreachable. Not yet contacted is never counted as awaiting evacuation. The health officer is asked to review the set. |
| 3 | A Dwelling's village is the one named in its structured address (house number, village, subdistrict). The location places it on the map and never decides its village; a mismatch goes to `Data Quality Review`. |
| 4 | Several Flood Events may be open at once if their areas do not overlap, and a Flood Event may be open alongside a `PM2.5 Episode`. Every page shows a strip listing each open event and episode (`docs/design/information-architecture.md`). |
| 5 | Only an `Event Coordinator` declares, adjusts and closes an event. Service units see the event but cannot declare or close it. |
| 6 | **Emergency Enrollment:** Service Unit Staff and an Event Coordinator may do it. A person not yet in the registry is registered with the minimum facts of the Person Registration brief, and the national ID may be answered "not yet known". Being found during the event stands as a temporary reason for being in the registry; when the event closes the person goes to `Registration Review`.<br>**Handoff Export:** in V1 a printable document only, with no spreadsheet. It lists name, age band, house number and village, location, `Evacuation Priority`, `Medical Device Dependency`, caregiver and contact number, planned Evacuation Location, and Evacuation Status at the time of export. It has no `Person Identifier`, ADL score or diagnosis. Every page shows the export reference, the recipient and the time. |
| 7 | Every record made in the field carries an `Effective Time` beside the time it was entered. It defaults to the moment of entry, may be set earlier, and is never in the future. |
| 8 | After closing, an authorised District Health Office Staff member may add a correction with a reason. The original value is kept, and the after-event summary shows that corrections were made after closing. |
| 10 | V1 has no notifications. Units are told of a declaration outside the system, by phone or the existing LINE group, with only the event's name and area and never anyone's name or data. Anyone who opens the application sees the open event at once. |

### Still open

Nobody building from this brief may settle these by assumption.

| # | Question | Owner |
|---|---|---|
| 2 | `Evacuation Priority` criteria (OI-25), and how the list is ordered before they are approved. | Health officer |
| 9 | `External Navigation` is off (ADR-0031). How field staff navigate to a dwelling without it. | Legal and privacy review |
| 11 | Map provider and tile delivery. | Technical spike (ADR-0031) |

**Binding constraints:**
- Authorization: ADR-0009.
- Field-level encryption and identifier masking: ADR-0022.
- Flood domain: ADR-0023.
- Audit log: ADR-0029.
- Outside services: ADR-0031.
- `Synthetic Data` only in every design and test artifact: ADR-0018.
- One shared set of components and tokens across modules: ADR-0027.
