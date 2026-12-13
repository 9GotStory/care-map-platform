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
gh issue list --repo 9GotStory/care-map --state open -L 100 \
  --json number,title,labels,parent,blockedBy,blocking
```

Or check a single ticket's open blockers:

```bash
gh issue view <n> --repo 9GotStory/care-map --json blockedBy \
  --jq '[.blockedBy.nodes[] | select(.state == "OPEN") | .number]'
```

A ticket's **wave** is 0 when it has no open blocker, and otherwise one more than its highest-wave blocker. Tickets in one wave do not block each other.

## Snapshot (2026-12-14, recomputed live after `#24` closed)

Live query against `9GotStory/care-map`: `86` open issues in total.
- `4` open Specs (`#1`–`#4`).
- `53` V1 feature tickets under Specs `#1`–`#4`. `#24` closed, and its three child tickets `#113`, `#114` and `#115` are now counted here.
- `28` `ready-for-agent` fix-up tickets.
- `1` `needs-triage` issue: `#116`, a follow-up from `#24` that waits for the Product Owner.

### Governance Track (`Spec #91`): closed

`#92`–`#96` are closed, and `Spec #91` closed with Product Owner Final Acceptance. No governance ticket remains open; the V1 Feature Track is active.

### V1 Feature Track (`Specs #1–#4`, 53 open tickets, active)

`#24` closed (9GotStory/care-map-platform#35 and #36). Both critical paths (`*`, seven tickets each) now start at `#26`:
- `#26 → #27 → #28 → #29 → #30 → #32 → #46`
- `#26 → #53 → #55 → #60 → #61 → #62 → #63`

| Wave | Tickets |
| --- | --- |
| 0 | `#13` `#14` `#15` `#16` `#17` `#26*` `#41` `#113` `#114` `#115` |
| 1 | `#18` `#19` `#20` `#27*` `#42` `#43` `#53*` |
| 2 | `#21` `#23` `#28*` `#44` `#49` `#54` `#55*` |
| 3 | `#22` `#25` `#29*` `#31` `#33` `#34` `#39` `#45` `#50` `#56` `#57` `#60*` |
| 4 | `#30*` `#35` `#37` `#38` `#40` `#47` `#48` `#52` `#58` `#59` `#61*` |
| 5 | `#32*` `#36` `#51` `#62*` |
| 6 | `#46*` `#63*` |

- **Highest fan-out** (open blockers, fix-ups included):
  - 5 each: `#20`, `#21` and `#28`.
  - 4 each: `#17`, `#22`, `#26`, `#29` and `#55`.
- **Wave 0 fan-out:**
  - `#26`: 4 (`#27`, `#42`, `#43`, `#53`)
  - `#17`: 4 (`#19`, `#20`, `#55`, `#63`)
  - `#15`: 3
  - `#14`: 2
  - `#16`: 2
  - `#41`: 2
  - `#13`: 1
  - `#113`: 1 (`#61`)
  - `#114`: 1 (`#34`)
  - `#115`: 1 (`#35`)
- **Tracer bullets:**
  - `#27` (Flood): Wave 1, blocked only by `#26`.
  - `#41` (PM2.5): Wave 0.
  - `#53` (Work Queues): Wave 1, blocked by `#26`.
- **Next recommended tickets:**
  - **Primary worktree:** `#26` (home by role and the open-event strip). It heads both critical paths and unblocks the Flood tracer bullet `#27`, the Work Queues tracer bullet `#53`, `#42` and `#43`.
  - **Optional second worktree:** `#17` (fan-out 4). It heads a six-ticket chain into `#55` and `#63`.
  - **After those, off the critical path:** `#41`, then `#113`, `#114` and `#115`, each before the ticket it blocks (`#61`, `#34` and `#35`).
  - **Before `#27` uses the contract:** the Product Owner answers `#116`, which settles which Persons by area returns and which protected field each contract query reads.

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
