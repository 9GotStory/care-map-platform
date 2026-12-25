# Brief: District Office Work Queues

Confirmed by the Product Owner on 2026-12-09 through `/impeccable shape`. Workflow level only: no visual direction, which belongs to the new `DESIGN.md` and the Product Owner's visual sign-off (ADR-0027). Terms in `code style` are defined in `GLOSSARY.md`; where this brief and an ADR differ, the ADR governs. The queues' place in the application is set in `docs/design/information-architecture.md`, section 8.

**Mode:** Operate. Mostly desk work at the district office.

## 1. Job and audience

| User | Job |
|---|---|
| `District Health Office Staff` | Work through the queues one item at a time, and decide each with a reason: `Data Quality Review`, possible duplicates (leading to `Person Merge`), `Unassigned` people, `Registration Review` and `Transfer` requests. |
| `Service Unit Staff` | Answer questions the district office sends about their people, and request a Transfer from the person page. |

## 2. Outcome

- **After migration:** a large first backlog comes from the legacy data. Examples:
  - ADL scores that contradict their group;
  - unclear units, including `00588`;
  - legacy อพยพด่วน values.

  It is cleared item by item, and nothing is fixed automatically.
- **Afterwards:** a small weekly trickle from imports, unit reports and automatic checks.
- **Every resolution:**
  - has a stated reason;
  - keeps the original values;
  - can be traced to who decided and when.
- **Flagged people still count.** People with open items stay on every operational list with their flag. An open item never hides anyone, and never makes anyone look safe.

## 3. Structural thesis (not visual)

- **One queue page with a tab per queue.** The information architecture's four tabs gain a fifth, **Transfer requests**, because Transfer now begins with a request. Each tab shows how many items are open and how many are waiting for a unit.
- **Each item opens a resolution view.** The view shows:
  - what conflicts;
  - the values side by side, each with its `Source Record`;
  - the person's current state.

  The actions are explicit, and every action needs a reason.
- **Two ways to get facts from the field, at the district office's choice:**
  1. **Ask the unit in the system.** The question goes to the `Primary Responsible Unit`, appears as a flag on that unit's list and on the person page, and the unit answers in text. The district office still decides.
  2. **Ask outside the system,** by phone or LINE. The district office then decides in the system and records what it learned in the reason.

  As with event notices, nothing about the person is sent outside the system.

## 4. Sequence by queue

1. **Data Quality Review**
   - **Item types** include:
     - migration conflicts;
     - absence from an import file (ADR-0008);
     - an anomalous reference between modules (ADR-0014);
     - a Dwelling whose village does not match its location;
     - an import conflict (ADR-0033).
   - **Actions:**
     - correct the value through the relevant named operation;
     - confirm the record as it stands;
     - ask the unit;
     - mark the record `Registered in Error`.
   - No value is chosen as true without a decision.
2. **Possible duplicates**
   - Both records are shown side by side in full, because the district office sees everything.
   - Merging needs the `Registry Steward` permission (decision 4).
   - **Not the same person:** the pair is marked as such and never flagged again.
   - **Unsure:** ask the unit or units.
   - **Same person:** a `Person Merge`:
     - a preview shows what will be combined;
     - each conflicting fact is chosen one by one;
     - the Primary Responsible Unit to keep is chosen;
     - nothing is lost, and there is a way back (ADR-0006).
3. **Unassigned**
   - Each person is shown with their village, and a unit suggested from its `Service Area`. The suggestion is never applied by itself.
   - Assigning a unit records a reason.
4. **Registration Review**
   - These are people in the registry whom no `Vulnerability Membership` explains, including people added through `Emergency Enrollment` once their event has closed.
   - **Actions:**
     - establish a reason, for example through a new `ADL Assessment` or another group;
     - end the registration with the right `Registration Status`.
   - Nobody is removed while the review is pending.
5. **Transfer requests**
   - The sending or the receiving unit requests a Transfer from the person page, with a reason.
   - The district office approves or rejects it with a reason, and may also transfer someone directly.
   - The Primary Responsible Unit does not change while a request is pending.
   - After approval the history is kept, and the receiving unit sees the person.
   - Approving and rejecting stand side by side, neither more prominent, with one reason for either.
   - A request that can no longer be approved, because the person is not `Active` or another unit is responsible by now, stays in the queue. It says what changed and can only be rejected.

## 5. States and ranges

- **Item states:** open, waiting for a unit (showing how many days, with no overdue state), and resolved (showing the outcome).
- **One person may have several open items.** The person page lists them all.
- **Backlog size:**
  - unknown until a migration dry run (ADR-0026);
  - plan for tens to a few hundred items in the first backlog;
  - after that, a handful a week.
- **Permissions and saving:**
  - A unit sees only the questions about its own people, and cannot close an item.
  - Saving and audit follow the other briefs: a failed save is stated plainly, and the save fails if the audit event cannot be written (ADR-0029).

## 6. Interaction intent

- **District office desktop:** a dense list per tab, with the resolution view beside or over it, and a move to the next item after each decision so that a backlog is worked through in one sitting.
- **Service unit phone:** answering a question takes a few taps and a short text.
- **Before confirming:** `Person Merge` and `Registered in Error` show their consequences first.
- **Distinct appearance:** queue item states and the person's own flags look different from each other. Colour is never the only signal (ADR-0027).

## 7. Anti-goals

- No automatic fix, automatic merge or automatic unit assignment.
- No deletion.
- No resolution without a reason.
- No open item ever hides a person from Flood or PM2.5 lists.
- No person data in a message sent outside the system.

## 8. Decisions and open questions

### Decided through `/grill-with-docs` (Product Owner, 2026-12-09)

| # | Decision |
|---|---|
| 1 | Several `Unassigned` people may be assigned to one unit in a single action, with one shared reason and a list to check before confirming. Each person still gets their own audit entry and history. Only unit assignment works in bulk; merges, `Registered in Error` and Data Quality Review resolutions are one at a time. |
| 2 | Go-live does not wait for the migration backlog to clear. Every open item shows as a flag on the person. Before go-live the Product Owner reviews the backlog by type from the migration dry run, and Unassigned people are cleared first, because nobody's list holds them during a flood. |
| 4 | Every District Health Office Staff member may ask units, confirm records, correct through named operations, assign units and decide Transfer requests. `Person Merge`, undoing one, and Registered in Error need the `Registry Steward` permission, granted to named staff. |
| 6 | There is no overdue state for a question to a unit. Both sides see how many days it has waited, the office's list can be sorted by waiting time, and the office may follow up outside the system or decide with a reason at any time. |

### Still open

Nobody building from this brief may settle these by assumption.

| # | Question | Owner |
|---|---|---|
| 3 | How a `Person Merge` is undone, and for how long (ADR-0006). | Specification |
| 5 | The full list of Data Quality Review item types, taken from a migration dry run and the import profiles (ADR-0026, OI-51). | Specification |

**Binding constraints:**
- Registry model: ADR-0004 to ADR-0008.
- Authorization: ADR-0009.
- Cross-module references: ADR-0014.
- Migration: ADR-0026.
- Audit log: ADR-0029.
- Imports: ADR-0033.
- `Synthetic Data` only in every design and test artifact: ADR-0018.
- One shared set of components and tokens across modules: ADR-0027.
