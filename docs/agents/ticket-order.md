# Ticket order

Which ticket to start next. The live GitHub native blocking edges in `9GotStory/care-map` (`docs/agents/issue-tracker.md`, **Blocking**) are the sole source of truth; this file holds the rules for choosing among startable tickets and a dated snapshot recomputed from those edges.

## Rules

A ticket is **startable** when it has no open blocker. Among startable tickets, pick in this order:

1. **Critical path first.** The critical path is the longest chain of open blocking edges; a day lost on it is a day lost on the whole plan.
2. **Then fan-out.** The ticket that blocks the most open tickets unlocks the most work.
3. **Tracer bullets open their track.** Each spec's tracer bullet goes before the rest of that spec's tickets.
4. **A small fix-up ticket** (a review decision, a follow-up) fits between two feature tickets. It overtakes the critical path only when it closes a safety or real-data gap.

**Parallel work** runs in at most **two git worktrees** (`AGENTS.md`, Multi-Agent & Worktree Safety): one follows the critical path, the other takes an off-path ticket from the same wave. Merges stay **one PR at a time**, with `pnpm verify` re-verified on `main` after each merge, since merge protection is not enforced on this repository (`ADR-0028`).

## Recomputing the order

Recompute from live GitHub data whenever a ticket closes or a blocking edge changes. Query all open issues and their native `blockedBy` edges in `9GotStory/care-map`:

```bash
gh issue list --repo 9GotStory/care-map --state open -L 200 \
  --json number,title,labels,parent,blockedBy,blocking
```

Or check a single ticket's open blockers:

```bash
gh issue view <n> --repo 9GotStory/care-map --json blockedBy \
  --jq '[.blockedBy.nodes[] | select(.state == "OPEN") | .number]'
```

A ticket's **wave** is 0 when it has no open blocker, and otherwise one more than its highest-wave blocker. Tickets in one wave do not block each other.

## Snapshot (2026-12-25, recomputed live after `#59` closed)

Live query against `9GotStory/care-map`: `240` open issues in total.
- `4` open Specs (`#1`–`#4`).
- `16` V1 feature tickets under Specs `#1`–`#4`. `#46`, `#38`, `#52`, `#48`, `#33`, `#50`, `#42` and `#59` closed.
- `6` `ready-for-agent` fix-up tickets. `#295` and `#297` joined in triage on 2026-12-22, and `#267` and `#276` on 2026-12-23. `#290`, `#76`, `#75`, `#294`, `#118`, `#84`, `#83`, `#276`, `#267`, `#82`, `#97`, `#98`, `#100`, `#69`, `#70`, `#89`, `#72`, `#74`, `#79`, `#104`, `#110`, `#109`, `#108` and `#112` closed.
- `214` `needs-triage` issues:
  - `#117`–`#137` (18 open), follow-ups from the delivery of `#26`; `#118` was delivered (9GotStory/care-map-platform#149);
  - `#139`–`#150` (11 open), follow-ups from the delivery of `#17`; `#138` was delivered with `#55`, and `#141` with `#22`;
  - `#151`–`#165` (14 open), follow-ups from the delivery of `#53`; `#161` was delivered with `#20`;
  - `#166`–`#175`, follow-ups from the delivery of `#15`;
  - `#176`–`#185` (7 open), follow-ups from the delivery of `#16`; `#184` was folded into `#105`, and `#180` and `#182` were delivered with `#20`;
  - `#186`–`#189`, follow-ups from the delivery of `#41`;
  - `#190`–`#194`, follow-ups from the delivery of `#20`;
  - `#195`–`#200` (5 open), follow-ups from the delivery of `#27`; `#199` was delivered with `#28`;
  - `#201`–`#203`, follow-ups from the delivery of `#28`;
  - `#204`–`#207`, follow-ups from the delivery of `#55`;
  - `#208`–`#212`, follow-ups from the delivery of `#43`;
  - `#213` and `#214`, follow-ups from the delivery of `#14`;
  - `#215`–`#217`, follow-ups from the delivery of `#29`;
  - `#218`–`#220`, follow-ups from the delivery of `#44`;
  - `#221`–`#223`, follow-ups from the delivery of `#60`;
  - `#224` and `#225`, follow-ups from the delivery of `#113`;
  - `#226`–`#230` (4 open), follow-ups from the delivery of `#21`; `#227` was delivered with `#78`;
  - `#231`–`#233`, follow-ups from the delivery of `#45`;
  - `#234` and `#235`, follow-ups from the delivery of `#19`;
  - `#236`–`#238`, follow-ups from the delivery of `#114`;
  - `#239`–`#241`, follow-ups from the delivery of `#22`;
  - `#242` and `#243`, follow-ups from the delivery of `#34`;
  - `#244`–`#253`, follow-ups from the delivery of `#31`; `#254` was closed as a duplicate of `#118`;
  - `#255`–`#258`, follow-ups from the delivery of `#47`;
  - `#259`–`#264`, follow-ups from the delivery of `#49`; `#267` was delivered (9GotStory/care-map-platform#157);
  - `#265` and `#266`, follow-ups from the delivery of `#115`;
  - `#268`–`#271`, follow-ups from the delivery of `#25`;
  - `#272`–`#275` (3 open), follow-ups from the delivery of `#32`; `#273` was delivered with `#46`, and `#276` on its own (9GotStory/care-map-platform#155);
  - `#277`, a follow-up from the delivery of `#46`;
  - `#278`–`#281` (3 open), follow-ups from the delivery of `#78`; `#278` was decided and recorded in ADR-0012 (9GotStory/care-map-platform#190);
  - `#282`–`#285`, follow-ups from the delivery of `#81`;
  - `#286`–`#288`, follow-ups from the delivery of `#77`;
  - `#289`, a follow-up from the delivery of `#101`;
  - `#291` and `#292`, follow-ups from the delivery of `#105`; `#290` was delivered (9GotStory/care-map-platform#140), and `#293` was split in triage;
  - `#296`, split from `#293`;
  - `#298` and `#299`, follow-ups from the delivery of `#290`;
  - `#300`–`#307`, follow-ups from the delivery of `#76`;
  - `#308`–`#310`, follow-ups from the delivery of `#75`;
  - `#311`, a follow-up from the delivery of `#294`;
  - `#312`, a follow-up from the delivery of `#118`;
  - `#313` and `#314`, follow-ups from the delivery of `#84`;
  - `#315` and `#316`, follow-ups from the delivery of `#83`;
  - `#317`, a follow-up from the delivery of `#82`;
  - `#318` and `#319`, follow-ups from the delivery of `#97`;
  - `#320`, a follow-up from the delivery of `#98`;
  - `#321`, a follow-up from the delivery of `#100`;
  - `#322`, a follow-up from the delivery of `#89`;
  - `#323` and `#324`, follow-ups from the delivery of `#72`;
  - `#325`, a follow-up from the delivery of `#104`;
  - `#326`–`#329`, follow-ups from the delivery of `#110`;
  - `#330`–`#333`, follow-ups from the delivery of `#109`;
  - `#334`, a follow-up from the delivery of `#108`;
  - `#335`, a follow-up from the delivery of `#112`;
  - `#336`–`#339`, follow-ups from the delivery of `#38`;
  - `#340`–`#343`, follow-ups from the delivery of `#52`;
  - `#344` and `#345`, follow-ups from the delivery of `#48`;
  - `#346`–`#348`, follow-ups from the delivery of `#50`;
  - `#349`, a follow-up from the delivery of `#42`;
  - `#350` and `#351`, follow-ups from the delivery of `#59`.

### Governance Track (`Spec #91`): closed

`#92`–`#96` are closed, and `Spec #91` closed with Product Owner Final Acceptance. No governance ticket remains open; the V1 Feature Track is active.

### V1 Feature Track (`Specs #1–#4`, 16 open tickets, active)

`#46` (9GotStory/care-map-platform#126 and #127), `#38` (9GotStory/care-map-platform#192), `#52` (9GotStory/care-map-platform#194), `#48` (9GotStory/care-map-platform#196), `#33` (9GotStory/care-map-platform#198), `#50` (9GotStory/care-map-platform#200), `#42` (9GotStory/care-map-platform#202) and `#59` (9GotStory/care-map-platform#204 and #205) closed; they blocked nothing. One chain of three tickets remains (`*`); every other chain is two:
- `#61 → #62 → #63`

| Wave | Tickets |
| --- | --- |
| 0 | `#13` `#23` `#35` `#36` `#37` `#39` `#51` `#54` `#56` `#57` `#58` `#61*` |
| 1 | `#18` `#40` `#62` |
| 2 | `#63` |

- **Highest fan-out** (open blockers, fix-ups included):
  - 1: `#13`, `#39`, `#61` and `#62`. No ticket blocks more than one, and no fix-up blocks another: `#75` is delivered (9GotStory/care-map-platform#144), so `#297` is startable. `#76` is delivered (9GotStory/care-map-platform#142). `#77` closed (9GotStory/care-map-platform#132), so `#90` is startable; `#101` is delivered (9GotStory/care-map-platform#134), `#105` (9GotStory/care-map-platform#136) and `#290` (9GotStory/care-map-platform#140).
- **Wave 0 fan-out:**
  - `#13`: 1 (`#18`)
  - `#39`: 1 (`#40`)
  - `#61`: 1 (`#62`)
  - `#23`, `#35`, `#36`, `#37`, `#51`, `#54`, `#56`, `#57` and `#58`: 0
- **Tracer bullets:**
  - `#27` (Flood): closed, so the Flood track is open.
  - `#41` (PM2.5): closed, so the PM2.5 track is open.
  - `#53` (Work Queues): closed, so the Work Queues track is open.
- **Next recommended tickets:**
  - **Primary worktree:** `#57` (Asking the unit; fan-out 0). The office can now decide a Transfer request, but it still cannot ask the Person's unit for the facts it needs. A Transfer cancels a question that waits, and `#59` built what a Transfer does, so that part is ready. Its screens, on the unit's phone first, need the PO Design Approval Gate. The one critical path starts with `#61`, which still waits for the Product Owner (below), and the other fan-out-1 tickets wait too: `#13` for the synthetic identifier namespace of OI-36, `#39` for `#201`. `#59` is delivered (9GotStory/care-map-platform#204 and #205): a unit asks for a Transfer, withdraws it and reads its outcome, the District Health Office decides it or transfers someone itself, and a death or an error mark cancels it. `#42` is delivered (9GotStory/care-map-platform#202): a subdistrict's PM2.5 readings can be followed over time with the gaps visible, and the District Health Office's home shows each subdistrict's reading status. `#50` is delivered (9GotStory/care-map-platform#200): an item lent to the Dwelling of a Person under Individual Monitoring, and its return, are recorded on that Person's page. `#33` is delivered (9GotStory/care-map-platform#198): an Event Coordinator adjusts an open Flood Event's area after seeing who joins and leaves, and corrects its name or start with a reason, and the event keeps its history. `#48` is delivered (9GotStory/care-map-platform#196): an Event Coordinator adjusts an open PM2.5 Episode's area with a reason, and the follow-up list follows at once. `#52` is delivered (9GotStory/care-map-platform#194): PM2.5 ends Individual Monitoring on a death or on leaving Active, and deletes what it holds on a Data Disposition. `#38` is delivered (9GotStory/care-map-platform#192): Flood does the same, and is not Suspended while a Flood Event is open. Every Module that holds data about a Person now has handlers of its own, so a Data Disposition (`#25`) can finish; none can start until a Data Retention Policy is in force (OI-12). `#81` is delivered (9GotStory/care-map-platform#130), so an event is taken only as its Module declared it, and whatever a ticket raises is declared with its payload schema in its Module's manifest. `#77` is delivered (9GotStory/care-map-platform#132): one System Administrator grants alone, and the last one is kept. `#101` is delivered (9GotStory/care-map-platform#134): a grant is followed to the Person paths it opens and a Permission taken away is refused on the next request, so BEH-004 and BEH-005 are `Enforced`. `#105` is delivered (9GotStory/care-map-platform#136): the registry declares the Person data it stores as `registry-draft-4`, and a Module is no longer sent the Lifecycle Command its own event caused, so the registry does not wait on itself. `#76` is delivered (9GotStory/care-map-platform#142): a Module `Activated` under another Processing Declaration version than the one it declares is `Awaiting Re-approval`, and does no normal work until an approver approves that version. `#75` is delivered (9GotStory/care-map-platform#144): becoming `Activated` cites one reference for each of the Purpose and Legal Basis Review, the security review and the migration verification, a suspension or a Retirement cites a reason alone, and BEH-072 is `Enforced`. No safety or real-data gap is left in the fix-up queue. `#294` is delivered (9GotStory/care-map-platform#147): on the Modules screen a Processing Declaration and the status history read at `DESIGN.md`'s sizes, a label stands on its own value on a phone, a long reference or name wraps inside the card, and the declaration's heading is announced once. `#118` is delivered (9GotStory/care-map-platform#149): `pnpm verify` refuses `DESIGN.md`'s Secondary size written in a form Tailwind reads as a colour (DEC-027, `Enforced`). `#84` is delivered (9GotStory/care-map-platform#151): a failed attempt that cannot be recorded stays with its delivery, is named in the Operational Log, and no longer ends the dispatcher run. `#83` is delivered (9GotStory/care-map-platform#153): of two reviewers retrying one failed delivery at the same time, one is granted and the other is refused and audited as refused. No fix-up is left that needs no decision and no design gate (rule 4), so a feature ticket is next. `#112` is delivered (9GotStory/care-map-platform#188): the person page leads with the Dependency Level, names the Primary Responsible Unit once, and links each thing still to complete to its section; for District Health Office Staff the people list is titled ทะเบียนบุคคลกลุ่มเปราะบาง. `#108` is delivered (9GotStory/care-map-platform#185 and #186): the registration form, on Flood's page too, asks before anything typed is lost, the browser's Back included, and no draft is kept on the device. `#109` is delivered (9GotStory/care-map-platform#183): the registration form asks for a Recorded Age only when no full Date of Birth is known, and every dated form refuses a year below 2400, which was sent as a Common Era year in the 1400s before. `#110` is delivered (9GotStory/care-map-platform#181): a Person Name is recorded in three parts and the people list goes in Thai dictionary order; a name recorded before it is never split by the system and is left to a person (`#18`). `#104` is delivered (9GotStory/care-map-platform#179): a caregiver and a health volunteer can state a Recorded Age, and Active and Inactive have their Thai names on every screen. `#79` is delivered (9GotStory/care-map-platform#177): permission sets live in a lookup table, so a new one is a single `INSERT` in a migration. `#74` is delivered (9GotStory/care-map-platform#175): a Module ID has its own type, and its format is checked where manifests are validated. `#72` is delivered (9GotStory/care-map-platform#173): every page title is `DESIGN.md`'s Headline, 20px on a phone. `#89` is delivered (9GotStory/care-map-platform#171): each of the platform's screens and master data has its own title, and the English words shown are marked as English. `#70` is delivered (9GotStory/care-map-platform#169): the Worker's error codes are one shared, typed set, so a renamed code can no longer fall through to the generic message unseen. `#69` is delivered (9GotStory/care-map-platform#167): every `/api` response carries one correlation ID, the one its Audit Log and Operational Log entries hold. `#100` is delivered (9GotStory/care-map-platform#165): a Deployment whose master data holds a subdistrict outside its Geographic Scope is refused as misconfigured (ADR-0043). `#98` is delivered (9GotStory/care-map-platform#163): the office's name comes from the deployment configuration, never from code, and DEC-020 is `Enforced` for names. `#97` is delivered (9GotStory/care-map-platform#161): a Service Unit Staff role names a Service Unit of registry master data, and none is given while the registry is not `Activated`. `#82` is delivered (9GotStory/care-map-platform#159): one dispatcher run drains due deliveries in batches within a time budget. `#293` was triaged and split on 2026-12-22, so nothing waits on it. `#290` is delivered (9GotStory/care-map-platform#140): `pnpm verify` fails when the local account fixture activates a Module under a version its manifest does not declare. `#298` (the check uses the production comparison, which `#76` built) can now be triaged and settled. `#297` (the order of the Module card) is startable since `#75` closed; it needs the PO Design Approval Gate.
  - **Optional second worktree:** `#36` (Handoff Export; fan-out 0), in Flood while `#57` is in the Work Queues. It prints a planned Evacuation Location, which `#40` brings, so what it prints until then is settled at its start.
  - **Then:** `#61` (Person Merge; fan-out 1) once the Product Owner has decided. `#37` (closing an event) is startable, with fan-out 0.
  - **Before `#51`:** `#262` (putting a mistaken Protection Action right) needs the Product Owner's decision, because the review fixes the totals at close. `#345` (an adjustment that races a close, and one commit block for every change of an episode) is best settled with it.
  - **Before `#37`:** `#33` keeps every version of the area, so "every Person ever on the list" can be found from them. Until it is built nothing closes a Flood Event, so Flood cannot be Suspended once one is declared (`#38`). A Person who was already registered gets no temporary reason from an Emergency Enrollment (`#34`), so "everyone added" at closing is found from the enrollments. `#244` (the Evacuation Priority in force kept with each Evacuation Status record) needs triage first, because `#31`'s spec keeps the result in force "at each status record and at closing".
  - **Before `#61`:** `#223` and `#224` need the Product Owner's decision: what the comparison shows, and which device entries and memberships a merged Person shows. `#336` (how a Module's handler learns the merged-away Person IDs) and `#337` (what a merge does to Flood's status and override histories) are best settled with them.
  - **Before `#39`:** `#201` (ordinary Flood enrollment) needs triage, because only an Emergency Enrollment (`#34`) enrolls a Person in Flood yet.
  - **Before `#35`** (Emergency Access, startable since `#115` closed; fan-out 0): `#266` needs the Product Owner's decision: who becomes responsible for a Person registered under a grant. `#265` (the glossary term and its Thai name) is best settled before its screens, which need the PO Design Approval Gate. The longest a grant may last stays a setting until OI-15.
  - **Triage:** `#117`–`#351` wait in `needs-triage`. Several are Product Owner questions:
    - from earlier deliveries: `#119`, `#123`, `#129`, `#131`, `#136`, `#158` and `#159`;
    - from `#15`: `#166` (how an Assessment Unknown is recorded), `#169` (two ADL events), `#170` (a membership undone by an error mark) and `#172` (the Public Contract change);
    - from `#16`: `#177` (a description for "อุปกรณ์อื่น"), `#183` (the contact number format) and `#185` (how "no phone" is recorded);
    - from `#20`: `#190` (adding or ending a Supporting Care Unit, OI-52, which `#351` waits for too), `#191` (whether Unassigned reads as recorded) and `#192` (why a recorded answer is still listed in "ยังต้องเพิ่ม");
    - from `#27`: `#198` (field height on a phone) and `#200` (the Thai wording for Module Enrollment, best settled before or with `#201`);
    - from `#28`: `#203` (village headings, the tablet layout and gap wording on the Flood Event list);
    - from `#55`: `#204` (the glossary entry for Work Item) and `#205` (who a scheduled integrity check acts as). `#159` (villages no Service Area covers) can now be decided on the item types `#55` built;
    - from `#43`: `#209` (how staging reaches a proposed PM2.5 Episode);
    - from `#14`: `#214` (whether a Person with no Residence can be a possible duplicate);
    - from `#29`: `#216` (one Thai name for the Audit Log) and `#217` (a choice lost when the sign-in expires during a save);
    - from `#44`: `#218` (whether Individual Monitoring may begin before its Enrollment Criteria were approved);
    - from `#60`: `#221` (whether the other Person of a pair carries the flag) and `#223` (whether the comparison needs full histories, best settled before `#61`);
    - from `#113`: `#224` (which device entries and memberships a merged Person shows, best settled before `#61`). `#225` (the migration an undo needs) belongs with `#62`;
    - from `#21`: `#226` (whether a death's declared source stands for the reason ADR-0008 asks for), `#229` (which facts the API still accepts for a Deceased Person) and `#230` (declining a checklist item that is no longer true). `#228` (a move before a mistaken date of death) is a small gap beside them;
    - from `#45`: `#233` (one Thai wording for Unassigned). `#232` (PM2.5 reads the Dependency Level without showing it) is best settled before `pm25-draft-7` is approved for real data;
    - from `#19`: `#235` (whether the name search in the people list finds near matches);
    - from `#114`: `#238` (whether the registry's contract answers while the registry is not Activated), best settled before real data;
    - from `#22`: `#240` (points of the Registration Status screens that would change the approved design);
    - from `#47`: `#257` (whether a reached follow-up must answer the approved Warning-sign Screening), best settled before a screening is approved;
    - from `#49`: `#262` (who may correct a Protection Action, and whether one can be withdrawn), best settled before `#51` and before real use, and `#264` (what a panel says of the time before saving);
    - from `#115`: `#265` (whether a bounded grant is a term of its own) and `#266` (who becomes responsible for a Person registered under one), both before `#35`;
    - from `#25`: `#268` (which data keeps a Module from being Retired) and `#270` (how long the outbox keeps events about a Person), best settled with OI-12 and before real data;
    - from `#81`: `#285` (what a number field, and the Vulnerability Group in membership events, may carry under BEH-063), best settled with `#270` and before real data;
    - from `#77`: `#286` (whether a System Administrator confirms before suspending their own account or giving up the role, and whether one may suspend another in a single press), best settled before a second System Administrator is set up for real;
    - from `#101`: `#289` (whether the Audit Log entry of a change of access says which role or permission set was given, or whether ADR-0029 keeps that out), best settled before real data, the Audit Log being the only control on a sole System Administrator (ADR-0041);
    - from `#105`: `#291` (whether Flood and PM2.5 name Person data as the registry's declaration and GLOSSARY do, which needs new versions of their declarations) and `#292` (whether the risk acceptance of ADR-0035 covers the third parties' data the registry holds), both best settled before real data, and `#296` (whether a declaration's data entries are grouped, what marks third parties' data, and what the row is called), best triaged with `#291` so that each Module is approved once;
    - from `#32`: `#274` (pinch to zoom, naming unplaced Dwellings where there are no order numbers, and whether the Audit Viewer keeps "บนแผนที่ N คน"; `#46` delivered its fourth point);
    - from `#31`: `#248` (a band for people whose Evacuation Priority cannot be calculated, and whether they carry order numbers), `#249` (refusing or naming an override to the level already in force) and `#253` (three Priority Override details: wording, the "ปรับ…" button, withdrawing on a phone);
    - from `#84`: `#313` (whether an outbox event ID may appear in the Operational Log, since its event can name a Person to whoever reads D1, BEH-051), best settled before real data;
    - from `#98`: `#320` (whether `DESIGN.md` names the deployment's office in place of the literal "สสอ.สอง");
    - from `#89`: `#322` (whether an event's name may stand in a browser title: PM2.5 puts it there, Flood does not);
    - from `#72`: `#323` (whether the Headline line height of 1.3 stands for a two-line Thai title, whose marks come very close).

    From `#47`: `#255` (follow-ups under a merged-away Person ID missing from the history) is best settled with `#61`; `#256` (where the history view is shaped) and `#258` (one way for option rows to take a cover colour) are refactors.

    From `#49`: `#259` (a save sent again is answered in different ways) is a gap to weigh before real data: a follow-up sent again after its episode closed is told it was not recorded. `#260` (small points of the API), `#261` (migrations cite the wrong ADR) and `#263` (the steps of a recording panel, written once) are tidying. `#267` (a test that failed at random when an ID held the figure it looks for) is delivered (9GotStory/care-map-platform#157).

    From `#34`: `#242` (a registry change saved between a Module's check and its write, BEH-064) is a gap to weigh before real data, and `#243` (a check on client imports between Modules) is a harness rule.

    From `#31`: `#244` (the priority in force at each status record) is best settled before `#37`. `#247` (an override's time and reason for everyone on the list) and `#252` (where a Person moved after an override) are screen gaps; `#250` (the criteria's levels and a readable name), `#251` (sort headings that sort one way) and `#246` (one registry read per list read) tidy the Flood Event list; `#245` (one vocabulary for versioned criteria) is a refactor. `#254` repeated `#118` (`text-secondary` as a font size on the module activation page) and was closed as its duplicate on 2026-12-23; `#118` is delivered (9GotStory/care-map-platform#149).

    From `#32`: `#276` (focus and timing checks that fail by chance on a busy machine) is delivered (9GotStory/care-map-platform#155) for the client and Worker suites. The workflow suite keeps the default time limit, and `#150` (its hook test times out under load) can still stop `pnpm verify` on a busy machine: small, and worth triaging early. `#272` (shared Flood test setup and a batched read loop) and `#275` (repeated client shapes, some of them settled with `#46`) are tidying.

    From `#46`: `#277` (one copy of the PM2.5 episode page's test fixtures) is tidying, best done with `#272`. The Module's Processing Declaration became `pm25-draft-6` there and is `pm25-draft-7` since `#50`, so PM2.5 stops until that version is approved (ADR-0040).

    From `#25`: `#269` (deliveries no retry can help, and a write that lands after Retirement) is a gap to weigh before a Module is Retired for real. `#271` (screens for Data Disposition and Retirement) needs the PO Design Approval Gate.

    From `#78`: `#280` (a handler's own SQL that spells another table's name is refused as a foreign table) is a gap that stays while the port carries SQL (`#278`); it did not block `#38`. `#279` (a command's cause, and what a Module says it holds about a Person, are still outside the port) is a gap to close before real data. `#281` (one listening Module for the outbox tests) is tidying, best done with `#272` and `#277`.

    From `#81`: `#282` (a Data Quality Review item whose owner or type is no longer declared cannot be decided) is a gap to weigh before real data, and before any Module drops an item type. `#283` (the two event rules read only a declaration that writes out its event type) is a harness rule's reach, and `#284` (one list of the kinds a payload may hold, and declarations typed where they are written) is tidying.

    From `#77`: `#287` (the account page says the last System Administrator rule only after a refusal, and the saved and refused wording) and `#288` (24px targets on a phone, three fields named the same, a placeholder's contrast) are screen gaps, best taken with `#90`.

    From `#105`: `#293` (the design critique findings left on the Modules screen) was split in triage on 2026-12-22. Its small fixes were `#294`, now delivered (9GotStory/care-map-platform#147); the order of the Module card is `#297`, and the Synthetic Data label on a long page is `#295`, both `ready-for-agent`; `#296` stays in `needs-triage`. `#290` (a declaration version typed by hand in the manifest and the local fixture) was delivered (9GotStory/care-map-platform#140). The registry's Processing Declaration became `registry-draft-4` there and is `registry-draft-5` since `#59`, and `#76` is delivered (9GotStory/care-map-platform#142), so the registry stops wherever that version is not approved yet (ADR-0040).

    From `#76`: `#301` (whether a Public Contract still answers while its Module is `Suspended` or `Awaiting Re-approval`; `#238` asks the same of the registry's), `#302` (which version a suspension from `Awaiting Re-approval` records) and `#305` (showing an approver what changed between two versions, and since when the Module has waited) need the responsible person's decision, `#301` and `#305` before real data. `#303` (a status change from an out-of-date page can record another act than the one shown) is a gap to weigh before real data. `#300` (registry screens do not say why the registry is not served) is a screen gap that a deploy now reaches. `#304` (nothing at the top of the Modules screen says a Module awaits re-approval) needs the PO Design Approval Gate and is best taken with `#297`. `#306` (small items left on that state of the screen; its fourth was delivered with `#75`) fits with `#311`, and `#307` (the word "standing" against the GLOSSARY, and two small repeats) is tidying.

    From `#75`: `#309` (small items left on the fields where an approver cites the reviews) holds two questions for the Product Owner: whether the labels, which read as a result, should name the document number, and how a wrong reference is put right in a history that is never edited, the second best settled before real data. Its other items (Enter in a reference field, copying a reference, a hint on the reason) are small screen changes that fit with `#306`. `#308` (the later migration that drops `review_references`) is the contract step of migration 0037: the write stops first, then the column goes. `#310` (10px corners and a 1px outline on a field with a problem, both from shared classes) is best taken with `#194` and `#198`.

    From `#294`: `#311` (small items left on the declaration block and the history of the Modules screen) holds the eleven findings of the design critique that were not fixed there, a note on the tests, and two open questions. Three of its items (the history's heading, the history's order, a fold for older entries) touch what `#297` redesigns and are best taken there or after it; one (a Module's name no stronger than the headings under it) needs a step in `DESIGN.md`, which is the Product Owner's to add. The rest are small screen changes that fit with `#306` and `#309`.

    From `#118`: `#312` (the Secondary type size) holds the sixteen findings of the design critique, none of them in a file `#118` changed. The widest is that `text-sm` stands in for Secondary in about 40 client files with another line height, which DEC-027 does not see and DEC-024 (`Planned`) would; with it, the size tokens are px while the rest of the type is rem. Two are the Product Owner's, because they change `DESIGN.md`: the open-event strip's size on a phone (with `#119`) and one specification for a count label. Its items on the saved message fit with `#306`, `#309` and `#311`, and its items on the district overview with `#121` and `#155`.

    From `#84`: `#314` (a postponement that cannot be recorded still ends the dispatcher run) is the same gap on the other write in the dispatcher's `catch`, best taken with `#317`; what its log entry names waits on `#313`.

    From `#83`: `#315` (the test of two retries at once does not pin their interleaving) is tidying of a test that guards the fix today. `#316` (a retry of a delivery deleted meanwhile would still be audited as granted) cannot happen while nothing deletes deliveries, and is best settled with `#270`.

    From `#82`: `#317` (a dispatcher run that throws keeps the scheduled jobs from starting in that minute) is a gap to weigh before real data. The dispatcher's batch size and time budget are provisional until the capacity test (OI-41).

    From `#97`: `#318` (`pnpm arch` does not see a platform file that imports a Module's internals) is a harness rule's reach, best settled with `#243`. `#319` (the authorization steps written twice, and each account action named twice) is tidying. Three points of its design critique were added to `#288`.

    From `#100`: `#321` (nothing checks that only the composition root asks the registry for its subdistrict codes without a context) is a harness rule's reach, best settled with `#318`.

    From `#89`: `#322` also holds the tests of the Flood and PM2.5 titles, and one source for a title and its heading, which can be weighed now that `#72` gives every page title one style.

    From `#72`: `#323` also holds three small points next to page titles: two on the account screens fit with `#90` and `#288`, and one is on master data. `#324` (whether the check on page titles becomes an architecture rule, and what it does not see) is best settled with DEC-024.

    From `#104`: `#325` (a search result and a review item repeat the word in "ทะเบียน: พักทะเบียน") is a small wording choice, best taken with `#240`.

    From `#110`: `#326` (the other lists of people go in the same Thai order) needs a choice of lists, and for Flood and PM2.5 a change to the Public Contract. `#327` (whether a family name not recorded is a gap, and a pair that differs only by a space) and `#328` (the registration brief still asks for a full name) need the Product Owner. `#329` is tidying.

    From `#108`: `#334` (a Back of several steps, onto an entry the router did not make, leaves the registration form without asking) is a small gap.

    From `#112`: `#335` (whether a section's last-changed line may stand under what is not recorded) is a small wording choice for the Product Owner.

    From `#38`: `#336` and `#337` belong with `#61`, and the undoing in `#337` with `#62`. `#338` (someone added just after leaving Active can drop off the event's list) needs a choice of what the list promises meanwhile. `#339` (a Flood Event declared as Flood is being suspended can be left open) is a narrow gap to weigh before real data, best settled with `#242`.

    From `#52`: `#340` (someone back to Active before PM2.5 hears they left cannot be enrolled again yet) is best decided with `#338`. `#341` (an ending is dated when it was recorded, not when it took effect) and `#343` (endings are not in the Audit Log, and PM2.5's history has no database guard against deletion) reach Flood too, the second in part, and are gaps to weigh before real data. `#342` (how the history says the registry ended an enrollment, and that the fact was corrected since) is the Product Owner's.

    From `#48`: `#344` (what the area panel says when a subdistrict is taken out, on a zoomed desktop and in its history, and its place in `DESIGN.md`) is the Product Owner's. `#345` belongs with `#51`.

    From `#33`: no new issue. `#344` now covers Flood's panels too, and `#196` (naming the villages that overlap) covers adjusting an area as well as declaring.

    From `#50`: `#346` (who may put a mistaken record of lent equipment right) and `#347` (whether the page names the house an item is at, and which house a loan dated before a move belongs to) are the Product Owner's, the first best settled with `#262` and both before real use. `#348` (two gaps in the forms of the PM2.5 section) is small.

    From `#290`: `#298` (the fixture check keeps its own reading of the approved version and its own `Awaiting Re-approval` comparison) can be settled now that `#76` built the production one (`standingOf`). `#299` (the check reads only the first of the three files `pnpm db:seed:local` applies) is small.

    From `#59`: `#350` (a pending Transfer flagged on every list where the Person appears) is a screen gap, best taken with `#57`, which puts a flag of its own on the unit's list. `#351` (a receiving unit asking for someone it reaches) waits for OI-52.

    `#140` (subdistrict boundary data size) must be settled before real boundary data is loaded. `#167` (ADL writes racing) and `#186` (personal data left on screen after a refused re-read) are gaps to weigh before real data, as is `#210` (offline saves sent later, unseen). `#187` (an outcome for each averaging period) is what the reading history (`#42`) would need to say why a gap is there; the Product Owner decided on 2026-12-25 that a gap says only that data is missing. `#349` (a source that dates its readings off the hour could show a false gap) is best settled with the provider's contract (OI-20, OI-34), before a real source is connected.

### Standalone Fix-Up Queue (`ready-for-agent`, rule 4; 6 open)

- **Safety and real-data gaps:** these may overtake the critical path (rule 4).
  - None open. `#75` (ADR-0040) is delivered (9GotStory/care-map-platform#144), after `#76` (9GotStory/care-map-platform#142): the registry, Flood and PM2.5 are each served only where the version they declare is approved (`registry-draft-5`, `flood-draft-3`, `pm25-draft-7`), and each approval names its three reviews. `#290` is delivered (9GotStory/care-map-platform#140), so `pnpm verify` holds the local fixture to those versions.
- **The gate itself:**
  - None open. `#276` (9GotStory/care-map-platform#155) and `#267` (9GotStory/care-map-platform#157) are delivered. `#150` (the workflow suite's hook test times out under load) waits in `needs-triage`.
- **Modules screen, from `#105`:**
  - `#297`: the card leads from the declaration to the decision. Startable since `#75` closed; it needs the PO Design Approval Gate.
- **Startable since `#77` closed:**
  - `#90` (account screens, including `#87` and `#88`): best taken with `#287` and `#288` once they are triaged.
- **Registry, from `#12`:** `#104` (9GotStory/care-map-platform#179), `#110` (9GotStory/care-map-platform#181), `#109` (9GotStory/care-map-platform#183), `#108` (9GotStory/care-map-platform#185 and #186) and `#112` (9GotStory/care-map-platform#188) are delivered.
  - `#111`: the registry shell and palette, including `#106`. It needs the PO Design Approval Gate.
- **Platform:**
  - Outbox: none open. `#84` (9GotStory/care-map-platform#151), `#83` (9GotStory/care-map-platform#153) and `#82` (9GotStory/care-map-platform#159) are delivered.
  - The delivery review screen: `#86`, which needs the PO Design Approval Gate.
  - The shell: `#295` (the Synthetic Data label stays in view on a long page), which needs the PO Design Approval Gate.
  - Configuration: none open. `#98` (9GotStory/care-map-platform#163) and `#100` (9GotStory/care-map-platform#165) are delivered.
  - Master data history: `#99`, which needs the PO Design Approval Gate.
  - Permission sets: none open. `#79` (9GotStory/care-map-platform#177) is delivered.
  - Service Units of roles: none open. `#97` (9GotStory/care-map-platform#161) is delivered.
  - Starter fix-ups: none open. `#69` (9GotStory/care-map-platform#167), `#70` (9GotStory/care-map-platform#169), `#89` (9GotStory/care-map-platform#171), `#72` (9GotStory/care-map-platform#173) and `#74` (9GotStory/care-map-platform#175) are delivered.
- **Closed in triage on 2026-12-13:**
  - as duplicates: `#71` (into `#89`), `#80` (into `#77`), `#87` and `#88` (into `#90`), `#102` (into `#15`), `#103` (into `#20`), `#106` (into `#111`) and `#107` (into `#19`);
  - as already implemented: `#85`.
- **Closed in triage on 2026-12-22:**
  - `#293`, split into `#294`, `#295`, `#296` and `#297`; three of its findings were already covered by `#72`, `#75` and `#134`.
- **Closed in triage on 2026-12-23:**
  - as a duplicate: `#254` (into `#118`, since delivered).
