# Brief: Person Registration and Upkeep

Confirmed by the Product Owner on 2026-12-08 through `/impeccable shape`. Workflow level only: no visual direction, which belongs to the new `DESIGN.md` and the Product Owner's visual sign-off (ADR-0027). Terms in `code style` are defined in `GLOSSARY.md`; where this brief and an ADR differ, the ADR governs.

**Mode:** Operate. The same work is done at a desk and in the field.

## 1. Job and audience

- **`Service Unit Staff`** register people in their unit's area and keep their records current. Every task works both on a phone during a home visit and on a desktop at the unit.
- **Out of scope, for separate briefs:**
  - The district office's work: `Data Quality Review`, `Person Merge`, `Transfer` and `Unassigned` people.
  - Imports through `Import Profiles`.

## 2. Outcome

- Everyone the unit is responsible for has the facts Flood and PM2.5 need:
  - a `Dwelling` with a location;
  - a `Care Network`;
  - an `ADL Assessment`;
  - any `Medical Device Dependency`;
  - a responsible unit.
- Every fact shows when it was last confirmed.
- Each unit can see who is due for `Periodic Review` and work through that list.
- What is not known is shown as not known. Nothing is guessed or filled in.

## 3. Structural thesis (not visual)

- **The person page is the hub.** It summarises every registry fact in one place:
  - identity;
  - dwelling and residence;
  - care network;
  - health;
  - vulnerability memberships;
  - responsible unit;
  - registration and vital status.

  Each section shows whether its data is recorded, not recorded or unknown, and when it was last confirmed.
- **Every change goes through a named operation, never one large edit form.** For example, `Relocation` is separate from `Dwelling Correction`, and a new `ADL Assessment` is recorded rather than a score edited, which is not possible. This departs from the legacy system's single add-and-edit form, because ADR-0004, ADR-0005 and ADR-0008 make these different operations.
- **"My unit's people" is the starting point of daily work.** It has views for people due for review and for people whose records are incomplete.

## 4. Sequence

1. **Find before registering**
   - Search by name, birth year or village.
   - `Identifier Search` takes a complete identifier only, needs its own permission and is recorded.
   - When a possible duplicate appears, choose the existing person, or register anyway with a possible-duplicate flag. Nothing is merged automatically.
2. **Register**
   - **Identity:** the date of birth is a full date, a year only, or unknown. A bare age is kept as a `Recorded Age`.
   - **`Person Identifiers`:** the Thai national ID is always answered, with the number or with a reason why there is none; other identifiers are optional. Record the `Identity Verification` status.
   - **Minimum to save:** decision 4. The rest of the record is added section by section.
   - **Dwelling:**
     - Choose an existing Dwelling, when the person shares a house with someone already registered, or create a new one.
     - A location taken from the device at the house is recorded as verified.
     - A pin placed on the map is recorded as unverified.
   - **Reason for being in the registry:** at least one, such as an ADL Assessment that places the person in Bed-bound or Home-bound, or another `Vulnerability Group` (OI-27).
   - **Care Network and Medical Device Dependency.**
   - **`Privacy Notice` delivery:** record whether it was given, could not be given, or was given to a representative. This is not consent.
3. **Keep the record current (from the person page)**
   - **New ADL Assessment:** the `Dependency Level` and memberships follow the result, and the reason is shown.
   - **Relocation within the district:** may prompt a review of `Care Responsibility`, but never performs a `Transfer`.
   - **Dwelling Correction:** shows, before confirming, that it affects everyone living there.
   - **`Moved Out`.**
   - **Caregiver, health volunteer and device changes:** each kept with its history.
   - **Record a death:** needs a date and a source. Before confirming, it states plainly that every membership and enrollment will end. A mistaken record is put right through the correction workflow.
   - **`Registered in Error`:** authorised people only.
4. **Periodic Review**
   - Choose "still correct" for one section or for the whole person. This records the review date without changing data.
   - Otherwise, change the data through the relevant named operation.

## 5. States and ranges

**Data ranges**
- The registry holds about 350 people, from tens to around a hundred per unit.
- A Dwelling has one to three registered people.
- A person has zero to three caregivers.
- ADL Assessment history runs to several entries per person.

**States to keep visibly distinct**
- Caregiver: `No Caregiver` versus `Caregiver Not Recorded`.
- ADL: `Not Assessed`, `Assessment Unknown` or a confirmed result.
- Dwelling location: verified, unverified, or none.
- `Identity Verification` status.
- Review: due or overdue.
- Flags the unit sees but the district office resolves: possible duplicate, `Data Quality Review` and `Registration Review`.
- `Registration Status` and `Vital Status`, shown separately.

**Permissions and privacy**
- Person Identifiers are masked by default.
- People outside the unit's responsibility do not appear.

**Device location**
- It is a browser capability, not an outside service.
- It must handle a denied permission or no position found.
- The position is never sent anywhere else.

**Saving**
- A failed save is stated plainly.
- If the audit event cannot be written, the save does not succeed (ADR-0029).
- V1 is online only (ADR-0030).
- There are no drafts held on the server.

## 6. Interaction intent

- **Phone:** every task is available. Long forms are split into sections, each saved on its own. Targets are large and typing is kept to a minimum.
- **Desktop:** suited to heavy typing and checking records over.
- **Operations with knock-on effects** (death, moved out, a Dwelling Correction where several people live) show their consequences before confirmation.
- **Language:** Thai throughout, using the glossary's terms.

## 7. Anti-goals

- No "hide" button and no hard delete.
- The Dependency Level is never edited directly.
- No automatic merge, and no automatic Transfer on Relocation.
- No invented identifier or date of birth.
- No photo or file attachments; the legacy system has none and none has been decided.

## 8. Decisions and open questions

### Decided through `/grill-with-docs` (Product Owner, 2026-12-08 and 2026-12-09)

| # | Decision |
|---|---|
| 1 | The review date belongs to the person, but facts may be confirmed one section at a time; the person counts as reviewed once every section is confirmed. The interval itself is still open. |
| 2 | Possible duplicates are matched on a similar name, birth year and subdistrict. A match held by another unit shows only that the person may already exist at that unit, with none of their data, and the case goes to the District Health Office. |
| 3 | When a Service Unit registers a person, that unit becomes the `Primary Responsible Unit`. When the District Health Office registers, it chooses the unit or `Unassigned`. A person living outside their unit's `Service Area` is normal and raises no warning. |
| 4 | A registration can be saved once it has: full name; sex; a structured address (house number, village, subdistrict), with the location allowed to come later; the Thai national ID, answered either with the number or with a reason from a declared list why there is none; at least one reason for being in the registry; and the responsible unit set by decision 3. Other sections are added later and the person is shown as incomplete until they are. There are no drafts held on the server. |
| 7 | An authorised person in the Primary Responsible Unit or the District Health Office records a death, with the date and a source from a declared list (civil registration, a health facility, or a report from family or a health volunteer). An unconfirmed report leaves `Vital Status` unknown and ends nothing. |
| 9 | The address is structured as house number, village and subdistrict, with the subdistrict taken from master data. The village is the one named in the address, never inferred from the location. |
| 10 | Every record made in the field carries an `Effective Time` beside the time it was entered. |
| 11 | V1 supports the 13-digit identification number issued by the Department of Provincial Administration, for Thai and non-Thai people, and the passport. Identifiers are always masked; seeing one in full needs its own permission, a stated reason and an audit entry. Field staff have that permission only when it is granted to them. |

### Still open

Nobody building from this brief may settle these by assumption.

| # | Question | Owner |
|---|---|---|
| 1 | The `Periodic Review` interval. | Health officer |
| 5 | `Vulnerability Groups` beyond Bed-bound and Home-bound (OI-27), and their entry conditions. | Health officer, Product Owner |
| 6 | Whether the ADL Assessment records all ten items or only the total score (OI-24, OI-22). | Health officer |
| 8 | `Privacy Notice` content and delivery method (OI-07 to OI-10). | Legal and privacy review |
| 12 | The map provider for placing a pin. | Technical spike (ADR-0031) |

**Binding constraints:**
- Registry model: ADR-0003 to ADR-0008.
- Authorization: ADR-0009.
- Privacy Notice: ADR-0010.
- Identifier encryption and masking: ADR-0022.
- Audit log: ADR-0029.
- Outside services: ADR-0031.
- `Synthetic Data` only in every design and test artifact: ADR-0018.
- One shared set of components and tokens across modules: ADR-0027.
