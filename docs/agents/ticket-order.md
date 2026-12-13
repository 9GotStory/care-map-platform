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

## Snapshot (2026-12-14, recomputed live after the triage of 2026-12-13)

Live query against `9GotStory/care-map`: `83` open issues in total.
- `4` open Specs (`#1`–`#4`).
- `51` V1 feature tickets under Specs `#1`–`#4`.
- `28` `ready-for-agent` fix-up tickets.
- No `needs-triage` issue remains.

### Governance Track (`Spec #91`): closed

`#92`–`#96` are closed, and `Spec #91` closed with Product Owner Final Acceptance. No governance ticket remains open; the V1 Feature Track is active.

### V1 Feature Track (`Specs #1–#4`, 51 open tickets, active)

The triage of 2026-12-13 changed no V1 blocking edge, so the waves and both critical paths (`*`, seven tickets each) are as they were after `#12`:
- `#24 → #27 → #28 → #29 → #30 → #32 → #46`
- `#26 → #53 → #55 → #60 → #61 → #62 → #63`

| Wave | Tickets |
| --- | --- |
| 0 | `#13` `#14` `#15` `#16` `#17` `#24*` `#26*` `#41` |
| 1 | `#18` `#19` `#20` `#27*` `#42` `#43` `#53*` |
| 2 | `#21` `#23` `#28*` `#44` `#49` `#54` `#55*` |
| 3 | `#22` `#25` `#29*` `#31` `#33` `#34` `#39` `#45` `#50` `#56` `#57` `#60*` |
| 4 | `#30*` `#35` `#37` `#38` `#40` `#47` `#48` `#52` `#58` `#59` `#61*` |
| 5 | `#32*` `#36` `#51` `#62*` |
| 6 | `#46*` `#63*` |

- **Highest fan-out** (open blockers, fix-ups included):
  - 5 each: `#20`, `#21`, `#24` and `#28`. `#24` gained the fix-up `#97`.
  - 4 each: `#17`, `#22`, `#26`, `#29` and `#55`.
- **Wave 0 fan-out:**
  - `#24`: 5 (`#27`, `#34`, `#44`, `#61`, `#97`)
  - `#26`: 4 (`#27`, `#42`, `#43`, `#53`)
  - `#17`: 4 (`#19`, `#20`, `#55`, `#63`)
  - `#15`: 3
  - `#14`: 2
  - `#16`: 2
  - `#41`: 2
  - `#13`: 1
- **Tracer bullets:**
  - `#27` (Flood): Wave 1, blocked by `#24` and `#26`.
  - `#41` (PM2.5): Wave 0.
  - `#53` (Work Queues): Wave 1, blocked by `#26`.
- **Next recommended tickets:**
  - **Primary worktree:** `#24` (Public Contract for Feature Modules). It continues the critical path, unblocks the Flood tracer bullet `#27` with `#26`, and unblocks `#97`. When it lands, it adds the registry's recipients to its Processing Declaration (noted on `#24`).
  - **Optional second worktree:** `#26` (home by role and the open-event strip). It heads the other critical path and unblocks `#27`, `#42`, `#43` and `#53`.
  - **After those, off the critical path:** `#17` (fan-out 4), then `#41`. With `#26`, `#41` unblocks `#42` and `#43`.

### Standalone Fix-Up Queue (`ready-for-agent`, rule 4; 28 open)

- **Safety and real-data gaps:** these may overtake the critical path (rule 4).
  - `#105`: the registry's Processing Declaration lists the Person data it stores (`registry-draft-2`).
  - `#75` and `#76`: ADR-0040; before real data.
  - `#81`: Domain Event payloads are checked for health data and identifiers.
  - `#78`: the event handler port is limited to its own Module's tables. Do it before the first real handler.
- **Blocked:**
  - `#90` (account screens, including `#87` and `#88`): blocked by `#77`.
  - `#101` (BEH-004 and BEH-005 tests): blocked by `#77`.
  - `#97` (Service Unit check): blocked by `#24`.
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
  - Starter fix-ups: `#69`, `#70`, `#72`, `#74` and `#89`.
- **Closed in triage on 2026-12-13:**
  - as duplicates: `#71` (into `#89`), `#80` (into `#77`), `#87` and `#88` (into `#90`), `#102` (into `#15`), `#103` (into `#20`), `#106` (into `#111`) and `#107` (into `#19`);
  - as already implemented: `#85`.
