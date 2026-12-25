# Information Architecture

Decided by the Product Owner on 2026-12-09 through `/grill-with-docs`, after the three briefs in `docs/design/briefs/` and the V1 scope (OI-49, `docs/legacy/feature-parity-checklist.md`). Structure only: no visual direction, which belongs to the new `DESIGN.md` and the Product Owner's visual sign-off (ADR-0027). Terms in `code style` are defined in `GLOSSARY.md`; where this document and an ADR differ, the ADR governs. Screen labels below describe purpose; final Thai wording comes with the design.

## 1. Main sections

| Section | Who sees it |
|---|---|
| People in care (คนในความดูแล; for `District Health Office Staff`, ทะเบียนบุคคลกลุ่มเปราะบาง) | Users with access to people's data |
| Flood (น้ำท่วม) | Users with access to people's data |
| PM2.5 (ฝุ่น PM2.5) | Users with access to people's data |
| District Health Office work (งานของ สสอ.) | `District Health Office Staff` only |
| Administration (ผู้ดูแลระบบ) | Holders of the relevant `Permission` only |

A section the user has no permission for is not shown at all (ADR-0009).

## 2. Home after sign-in

| Role | Home |
|---|---|
| `Service Unit Staff` | The unit's people list. During a `Flood Event` whose area holds people of the unit, the home becomes that event's list instead, with the ordinary list one tap away. A `PM2.5 Episode` does not change the home. |
| `District Health Office Staff` | A district overview: open events, the size of each work queue, and the reading status of each subdistrict. Every figure opens the list behind it. The reading status is one tile that shows no PM2.5 figure and opens the PM2.5 section (Product Owner, 2026-12-25, with `9GotStory/care-map#42`). |
| `System Administrator` | Account management. |

## 3. Open-event strip

- While any Flood Event or PM2.5 Episode is open, every page shows a strip listing each one by name and area. Tapping one opens its work page.
- An episode the system has proposed but nobody has confirmed is shown only to an `Event Coordinator`.
- With no open event, there is no strip.

## 4. People in care

- **Who appears:**
  - Service Unit Staff see the people their unit is responsible for.
  - District Health Office Staff see every person in the district and can filter by unit.
- **Layout:**
  - One list, shown as cards on a phone and as a sortable table on a desktop, with the map as its companion view.
  - A row opens the person page; rows never expand in place.
- **Row content and filters:** as in `docs/legacy/feature-parity-checklist.md`, rows 7, 9 and 10.
- **Registering a new person:**
  - Starts from this list, and always begins with a search.
  - If no match is found, or the user chooses to register anyway, the minimum registration is filled in and saved.
  - The new person page then opens, showing the sections still to complete.
  - `Emergency Enrollment` follows the same flow, started from a Flood Event list.

## 5. Person page (the hub)

1. **Header:**
   - name and age;
   - `Dependency Level`, the most prominent fact after the name, with the ADL score, the day it was assessed and whether the criteria are provisional (Product Owner, 2026-12-13, with `9GotStory/care-map#112`);
   - `Primary Responsible Unit`, with since when, by whom and why. It is stated here and in no section;
   - `Registration Status` and `Vital Status`, shown separately;
   - any flags.

   For a `Deceased` person the header leaves out the `Dependency Level` and the unit, and their sections state them.
2. **Registry sections:** each item still to complete links to its section.
   - identity and identifiers (masked);
   - dwelling and residence;
   - care network;
   - health (ADL and devices);
   - vulnerability memberships;
   - responsible units.
3. **One section for each `Module` the person is enrolled in.** Examples: the Flood evacuation plan and status, and the PM2.5 follow-up history.
   - The PM2.5 section is shown for everyone, because `Individual Monitoring` starts there. It says whether the person is enrolled, whether they meet the criteria and whether a `Hazard Risk Assessment` exists, each on its own line (Product Owner, 2026-12-16, with `9GotStory/care-map#44`).
4. **History**, collapsed with its count inside the section it belongs to (Product Owner, with #20).

**A death** (Product Owner, 2026-12-16, with `9GotStory/care-map#21`):

- It is recorded from one link beside `Vital Status`, on a page that asks first whether it is confirmed. A confirmed death shows everything it will end before it can be confirmed.
- The page of a `Deceased` person offers nothing more to add to the registry; an ADL Assessment recorded in error can still be marked so. The District Health Office, which alone can still open it, sees first which modules have ended their enrollments.
- After a mistaken death is corrected, the list of what it ended stands above every other section until each item is restored or replaced. Nothing is restored without its own press.

**A change of `Registration Status`** (Product Owner, 2026-12-17, with `9GotStory/care-map#22`):

- It starts from links beside the status, and only those the reader may use. Under the status stand the day it took effect, the reason and who recorded it, then every earlier status, collapsed.
- One page asks first what happened: `Moved Out`, `Inactive` (District Health Office) or `Registered in Error` (`Registry Steward`). A reader with one choice is not asked. What stands in the way of `Inactive` is said instead of the form.
- `Moved Out` ends nothing in the registry by itself. The list of what should end stands above every other section until each item is ended by its own press. The `Primary Responsible Unit` comes last, with a warning to its own staff that they can no longer open the page afterwards.
- `Registered in Error` shows what it does before it can be confirmed, as an irreversible action. Its reversal has its own page.
- `Return to Active` shows what never ended and asks only for what did: where the Person lives, the unit, and a new ADL Assessment only when the last one explains nothing.
- The page of a Person who is not `Active` offers no Relocation, ADL Assessment or `Transfer`, and calls nothing that ended missing. Caregivers, numbers, devices and a death can still be recorded.

Every section shows whether its data is recorded, not recorded or unknown, and when it was last confirmed. A new module adds a section without changing the page's structure (ADR-0013). A `Transfer` request starts from this page, and the District Health Office decides it in its work queues.

**A `Transfer`** (Product Owner, 2026-12-25, with `9GotStory/care-map#59`):

- While a request waits, every reader of the page sees which unit asked for it, where to and why. The District Health Office also gets a link to it in the queue.
- The unit that asked may take its request back from this page or from its own list, with a reason, while it waits.
- A unit reads what became of its requests on a page of its own, คำขอโอนของหน่วย, opened from its people list and not from the main navigation. It shows the name, the receiving unit, the outcome and the office's reason. Once the unit no longer reaches the Person, it shows only that, with no way to the person page. Those that wait for the office come first, under a heading of their own, and the ended ones after. Each ended request names its outcome in the mark itself, and only an approval has a tick, so a refusal is not skimmed as one.
- The District Health Office transfers someone itself from the same place a unit asks: it chooses the unit and gives a reason, and the page says that it takes effect at once. This is not offered while a request waits; that request is decided first.
- Confirming a death, or marking a record `Registered in Error`, cancels a request that waits. Both pages say so before they can be confirmed. The request does not come back when either is undone.

**No shareable link.** A person page cannot be bookmarked or shared. It is reached only from a list, a search or a work queue, because no `Person ID` may travel in a URL or reach a platform log (ADR-0029). Back and reload still work by keeping the reference in the part of the address the browser never sends to the server.

## 6. Flood

- **What the section opens to:** every Flood Event, open ones first, then closed ones with their summaries. Several may be open at once, so the section never picks one; an open event's page is one tap away, here and from the open-event strip (Product Owner, with `9GotStory/care-map#28`).
- **Each open event has its own page, at its own address. It holds:**
  - the priority-ordered list with its companion map:
    - a unit sees its own people;
    - the District Health Office sees everyone and can filter by unit;
  - the overview by village and by unit (District Health Office);
  - the `Unassigned` people inside the area;
  - the `Handoff Export`.
- **Event Coordinator controls.** Declare, adjust the area, correct the name or start time, and close are shown only to an Event Coordinator.
- **Area.** An Event Coordinator adjusts an open event's area from a button under its name and area, on a desktop only; a phone says so in its place. How many people would join and leave the list is shown before it can be confirmed. No reason is asked for (Product Owner, 2026-12-25, with `9GotStory/care-map#33`).
- **Name and start time.** Corrected from a button beside it, on a desktop only, always with a reason. A start later than a status already recorded is refused, and the refusal says from when that status is, not whose it is (Product Owner, 2026-12-25, with `9GotStory/care-map#33`).
- **Event history.** It stands folded at the foot of the page: the declaration, each change of area and each correction, with what stood before, when and by whom. Everyone who can open the event sees it; how many people an area change moved is shown only to the District Health Office (Product Owner, 2026-12-25, with `9GotStory/care-map#33`).

## 7. PM2.5

- **Watch view.** The section opens to the readings for Song's eight subdistricts. Everyone who can open the section sees it.
- **Reading history.** Each subdistrict in the watch view leads to a page of its readings over the last 24 hours, 7 days or 30 days, each averaging period by itself, with the times no data arrived shown as gaps. Everyone who can open the section sees it. A gap says that data is missing, not why (Product Owner, 2026-12-25, with `9GotStory/care-map#42`).
- **Episode page.** While an episode is open, it holds the unit's follow-up list and the `Protection Actions`. The list comes right after the episode's name and area, and how the episode began goes to the foot of the page. The District Health Office sees everyone in the area, with progress by unit first (Product Owner, 2026-12-17, with `9GotStory/care-map#45`). The list has the map as its companion view, as a Flood Event's has (Product Owner, 2026-12-22, with `9GotStory/care-map#46`).
- **Area.** An Event Coordinator adjusts an open episode's area from a button beside it, on a desktop only; a phone says so in its place. Its history stands folded at the foot of the page, from the area it was confirmed with on, each change with its reason, time and author. Everyone who can open the episode sees it, because it says why their list changed (Product Owner, 2026-12-24, with `9GotStory/care-map#48`).
- **History.** Closed episodes are kept with their reviews.

## 8. District Health Office work

One page with a tab for each queue:
- `Unassigned`;
- `Data Quality Review`;
- `Registration Review`;
- possible duplicates, leading to `Person Merge`;
- `Transfer` requests, which units start from the person page (added 2026-12-09). Its second list holds every request that ended, including those cancelled, so it is not called decided (Product Owner, 2026-12-25, with `9GotStory/care-map#59`).

The workflows are set out in `docs/design/briefs/district-office-work-queues.md`.

## 9. Administration

- **Holds:**
  - account management;
  - the audit log, for holders of the Audit Viewer `Permission` (OI-52 decides who);
  - import, once an `Import Profile` is approved (OI-51).
- **No way into people's data.** Nothing in this section leads to people's records (ADR-0009, ADR-0029).

## 10. Access decided here

- **District Health Office Staff see everything.** They see every person in the district and every module's data. The access is granted explicitly to each account (ADR-0009).
- **Full identifiers stay behind a reveal.** The role holds `Identifier Reveal` and `Identifier Search` by default. Each reveal still needs a stated reason and an audit entry (ADR-0022), and lists, maps and dashboards never show identifiers.

## 11. Still open

| Question | Owner |
|---|---|
| The full permission model and who holds Audit Viewer (OI-52). | Product Owner |
| Import Profiles (OI-51). | Product Owner, District Health Office |
| Map provider (ADR-0031). | Technical spike |
| Final Thai labels for sections and screens. | `DESIGN.md` stage |
