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

## Snapshot (2026-12-16, recomputed live after `#55` closed)

Live query against `9GotStory/care-map`: `158` open issues in total.
- `4` open Specs (`#1`–`#4`).
- `43` V1 feature tickets under Specs `#1`–`#4`. `#55` closed.
- `28` `ready-for-agent` fix-up tickets.
- `83` `needs-triage` issues (`#138` closed with `#55`):
  - `#117`–`#137` (19 open), follow-ups from the delivery of `#26`;
  - `#139`–`#150`, follow-ups from the delivery of `#17`; `#138` was delivered with `#55`;
  - `#151`–`#165` (14 open), follow-ups from the delivery of `#53`; `#161` was delivered with `#20`;
  - `#166`–`#175`, follow-ups from the delivery of `#15`;
  - `#176`–`#185` (7 open), follow-ups from the delivery of `#16`; `#184` was folded into `#105`, and `#180` and `#182` were delivered with `#20`;
  - `#186`–`#189`, follow-ups from the delivery of `#41`;
  - `#190`–`#194`, follow-ups from the delivery of `#20`;
  - `#195`–`#200` (5 open), follow-ups from the delivery of `#27`; `#199` was delivered with `#28`;
  - `#201`–`#203`, follow-ups from the delivery of `#28`;
  - `#204`–`#207`, follow-ups from the delivery of `#55`.

### Governance Track (`Spec #91`): closed

`#92`–`#96` are closed, and `Spec #91` closed with Product Owner Final Acceptance. No governance ticket remains open; the V1 Feature Track is active.

### V1 Feature Track (`Specs #1–#4`, 43 open tickets, active)

`#55` closed (9GotStory/care-map-platform#66 and 9GotStory/care-map-platform#67), so `#56` and `#57` are startable, and `#58` and `#60` lost one blocker. Two critical paths (`*`) are equally long, five tickets each:
- `#43 → #44 → #45 → #47 → #51`
- `#14 → #60 → #61 → #62 → #63`

| Wave | Tickets |
| --- | --- |
| 0 | `#13` `#14*` `#19` `#21` `#23` `#29` `#31` `#33` `#39` `#42` `#43*` `#54` `#56` `#57` `#113` `#114` `#115` |
| 1 | `#18` `#22` `#25` `#30` `#34` `#40` `#44*` `#49` `#60*` |
| 2 | `#32` `#35` `#36` `#37` `#38` `#45*` `#50` `#52` `#58` `#59` `#61*` |
| 3 | `#46` `#47*` `#48` `#62*` |
| 4 | `#51*` `#63*` |

- **Highest fan-out** (open blockers, fix-ups included):
  - 5: `#21`.
  - 4 each: `#22` and `#29`.
- **Wave 0 fan-out:**
  - `#21`: 5 (`#22`, `#25`, `#38`, `#52`, `#59`)
  - `#29`: 4 (`#30`, `#35`, `#37`, `#38`)
  - `#43`: 3 (`#44`, `#45`, `#49`)
  - `#14`: 2 (`#34`, `#60`)
  - `#31`: 2 (`#36`, `#37`)
  - `#13`: 1 (`#18`)
  - `#19`: 1 (`#22`)
  - `#39`: 1 (`#40`)
  - `#113`: 1 (`#61`)
  - `#114`: 1 (`#34`)
  - `#115`: 1 (`#35`)
  - `#23`, `#33`, `#42`, `#54`, `#56` and `#57`: 0
- **Tracer bullets:**
  - `#27` (Flood): closed, so the Flood track is open.
  - `#41` (PM2.5): closed, so the PM2.5 track is open.
  - `#53` (Work Queues): closed, so the Work Queues track is open.
- **Next recommended tickets:**
  - **Primary worktree:** `#43` (criteria declarations, detection and episode confirmation). It heads a critical path and has the higher fan-out of the two that do (3), and it continues the PM2.5 track on synthetic criteria and the mock provider.
  - **Optional second worktree:** `#29` (off the critical paths; fan-out 4), which continues the Flood track from the event list.
  - **Then:** `#14` (search-first registration and Duplicate Detection; fan-out 2), which heads the other critical path. `#21` (recording and correcting a death; fan-out 5) is off the critical paths.
  - **Before `#39`:** `#201` (ordinary Flood enrollment) needs triage, because nothing can enroll a Person in Flood yet.
  - **After those:** `#113`, `#114` and `#115`, each before the ticket it blocks (`#61`, `#34` and `#35`).
  - **Triage:** `#117`–`#207` wait in `needs-triage`. Several are Product Owner questions:
    - from earlier deliveries: `#119`, `#123`, `#129`, `#131`, `#136`, `#158` and `#159`;
    - from `#15`: `#166` (how an Assessment Unknown is recorded), `#169` (two ADL events), `#170` (a membership undone by an error mark) and `#172` (the Public Contract change);
    - from `#16`: `#177` (a description for "อุปกรณ์อื่น"), `#183` (the contact number format) and `#185` (how "no phone" is recorded);
    - from `#20`: `#190` (adding or ending a Supporting Care Unit, OI-52), `#191` (whether Unassigned reads as recorded) and `#192` (why a recorded answer is still listed in "ยังต้องเพิ่ม");
    - from `#27`: `#198` (field height on a phone) and `#200` (the Thai wording for Module Enrollment, best settled before or with `#201`);
    - from `#28`: `#203` (village headings, the tablet layout and gap wording on the Flood Event list);
    - from `#55`: `#204` (the glossary entry for Work Item) and `#205` (who a scheduled integrity check acts as). `#159` (villages no Service Area covers) can now be decided on the item types `#55` built.

    `#140` (subdistrict boundary data size) must be settled before real boundary data is loaded. `#167` (ADL writes racing) and `#186` (personal data left on screen after a refused re-read) are gaps to weigh before real data. `#187` (an outcome for each averaging period) is best settled before `#42`.

### Standalone Fix-Up Queue (`ready-for-agent`, rule 4; 28 open)

- **Safety and real-data gaps:** these may overtake the critical path (rule 4).
  - `#105`: the registry's Processing Declaration lists the Person data it stores (`registry-draft-3`, since `#27` took `registry-draft-2`).
  - `#75` and `#76`: ADR-0040; before real data.
  - `#81`: Domain Event payloads are checked for health data and identifiers.
  - `#78`: the event handler port is limited to its own Module's tables. Do it before the first real handler.
- **Blocked:**
  - `#90` (account screens, including `#87` and `#88`): blocked by `#77`.
  - `#101` (BEH-004 and BEH-005 tests): blocked by `#77`.
- **Registry, from `#12`:**
  - `#104`: the confirmed registration lists.
  - `#110`: Person Name in three parts, Thai name order.
  - `#108`: warn before leaving the form.
  - `#109`: a shorter form on a phone.
  - `#112`: the person page leads with the Dependency Level.
  - `#111`: the registry shell and palette, including `#106`. It needs the PO Design Approval Gate.
- **Platform:**
  - `#77` (fan-out 2): ADR-0041, one System Administrator.
  - Outbox: `#82`, `#83` and `#84`.
  - The delivery review screen: `#86`, which needs the PO Design Approval Gate.
  - Configuration: `#98` (office name, DEC-020) and `#100` (Geographic Scope is fixed).
  - Master data history: `#99`, which needs the PO Design Approval Gate.
  - `#79` (permission-set lookup table).
  - `#97`: a Service Unit Staff role's Service Unit is checked against registry master data. It was unblocked when `#24` closed.
  - Starter fix-ups: `#69`, `#70`, `#72`, `#74` and `#89`.
- **Closed in triage on 2026-12-13:**
  - as duplicates: `#71` (into `#89`), `#80` (into `#77`), `#87` and `#88` (into `#90`), `#102` (into `#15`), `#103` (into `#20`), `#106` (into `#111`) and `#107` (into `#19`);
  - as already implemented: `#85`.
