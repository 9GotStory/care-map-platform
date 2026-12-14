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

## Snapshot (2026-12-14, recomputed live after `#17` closed)

Live query against `9GotStory/care-map`: `116` open issues in total.
- `4` open Specs (`#1`–`#4`).
- `51` V1 feature tickets under Specs `#1`–`#4`. `#17` closed.
- `28` `ready-for-agent` fix-up tickets.
- `33` `needs-triage` issues:
  - `#116`, a follow-up from `#24` that waits for the Product Owner;
  - `#117`–`#137` (19 open), follow-ups from the delivery of `#26`;
  - `#138`–`#150`, follow-ups from the delivery of `#17`.

### Governance Track (`Spec #91`): closed

`#92`–`#96` are closed, and `Spec #91` closed with Product Owner Final Acceptance. No governance ticket remains open; the V1 Feature Track is active.

### V1 Feature Track (`Specs #1–#4`, 51 open tickets, active)

`#17` closed (9GotStory/care-map-platform#44–#46). Five critical paths (`*`) now tie at six tickets each:
- `#15 → #20 → #44 → #45 → #47 → #51`
- `#16 → #20 → #44 → #45 → #47 → #51`
- `#41 → #43 → #44 → #45 → #47 → #51`
- `#27 → #28 → #29 → #30 → #32 → #46`
- `#53 → #55 → #60 → #61 → #62 → #63`

| Wave | Tickets |
| --- | --- |
| 0 | `#13` `#14` `#15*` `#16*` `#27*` `#41*` `#53*` `#113` `#114` `#115` |
| 1 | `#18` `#19` `#20*` `#28*` `#42` `#43*` `#54` `#55*` |
| 2 | `#21` `#23` `#29*` `#31` `#33` `#34` `#39` `#44*` `#49` `#56` `#57` `#60*` |
| 3 | `#22` `#25` `#30*` `#35` `#37` `#40` `#45*` `#50` `#61*` |
| 4 | `#32*` `#36` `#38` `#47*` `#48` `#52` `#58` `#59` `#62*` |
| 5 | `#46*` `#51*` `#63*` |

- **Highest fan-out** (open blockers, fix-ups included):
  - 5 each: `#20`, `#21` and `#28`.
  - 4 each: `#22`, `#29` and `#55`.
- **Wave 0 fan-out:**
  - `#53`: 3 (`#54`, `#55`, `#59`)
  - `#15`: 3 (`#19`, `#20`, `#58`)
  - `#41`: 2 (`#42`, `#43`)
  - `#27`: 2 (`#28`, `#54`)
  - `#16`: 2 (`#19`, `#20`)
  - `#14`: 2 (`#34`, `#60`)
  - `#13`: 1 (`#18`)
  - `#113`: 1 (`#61`)
  - `#114`: 1 (`#34`)
  - `#115`: 1 (`#35`)
- **Tracer bullets:**
  - `#27` (Flood): Wave 0.
  - `#41` (PM2.5): Wave 0, now on a critical path through `#43`.
  - `#53` (Work Queues): Wave 0.
- **Next recommended tickets:**
  - **Primary worktree:** `#53` (the Work Queues tracer bullet). It heads a critical path alone, ties for the highest Wave 0 fan-out (3), and opens the Work Queues track. `#138` (Data Quality Review items after a Dwelling Correction) waits in triage for `#55`, which `#53` unblocks.
  - **Optional second worktree:** `#15` (ADL history, Dependency Level and memberships). It heads a critical path and has fan-out 3. With `#16` it unblocks `#20`, the person page as hub.
  - **Then:** `#16`, so that `#20` and `#19` can start; and `#27` (the Flood tracer bullet), which heads its own critical path once the Product Owner answers `#116`.
  - **After those:** `#41` (the PM2.5 tracer bullet), then `#113`, `#114` and `#115`, each before the ticket it blocks (`#61`, `#34` and `#35`).
  - **Triage:** `#117`–`#150` wait in `needs-triage`. Several are Product Owner questions (`#119`, `#123`, `#129`, `#131`, `#136`), and `#140` (subdistrict boundary data size) must be settled before real boundary data is loaded.

### Standalone Fix-Up Queue (`ready-for-agent`, rule 4; 28 open)

- **Safety and real-data gaps:** these may overtake the critical path (rule 4).
  - `#105`: the registry's Processing Declaration lists the Person data it stores (`registry-draft-2`).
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
