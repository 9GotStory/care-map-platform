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

## Snapshot (2026-12-13, recomputed live after `#12` closed)

Live query against `9GotStory/care-map`: `92` open issues in total.
- `4` open Specs (`#1`–`#4`).
- `51` V1 feature tickets under Specs `#1`–`#4`.
- `8` `ready-for-agent` fix-up tickets.
- `29` `needs-triage` follow-ups.

### Governance Track (`Spec #91`) — closed

`#92`–`#96` are closed, and `Spec #91` closed with Product Owner Final Acceptance. No governance ticket remains open; the V1 Feature Track is active.

### V1 Feature Track (`Specs #1–#4`, 51 open tickets — active)

`#12` (the registry tracer bullet) closed with `9GotStory/care-map-platform#31` and `#32`. Two chains now tie as the critical path (`*`), each seven tickets long:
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

- **Highest fan-out** (open V1 blockers):
  - 5 each: `#20`, `#21` and `#28`.
  - 4 each: `#17`, `#22`, `#24`, `#26`, `#29` and `#55`.
- **Wave 0 fan-out:**
  - `#24`: 4 (`#27`, `#34`, `#44`, `#61`)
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
  - **Primary worktree:** `#24` (Public Contract for Feature Modules). It continues the critical path that `#12` led, and with `#26` it unblocks the Flood tracer bullet `#27`.
  - **Optional second worktree:** `#26` (home by role and the open-event strip). It heads the other critical path and unblocks `#27`, `#42`, `#43` and `#53`.
  - **After those, off the critical path:** `#17` (fan-out 4), then `#41`. With `#26`, `#41` unblocks `#42` and `#43`.

### Standalone Fix-Up & Triage Queue

- **Ready fix-up tickets** (`ready-for-agent`, rule 4; 8 open):
  - `#77`: ADR-0041, one System Administrator.
  - `#75` and `#76`: ADR-0040; before real data.
  - `#69`, `#70`, `#71`, `#72` and `#74`.
- **Untriaged follow-up issues** (`needs-triage`; 29 open), awaiting `/triage`:
  - `#78`–`#90`.
  - `#97`–`#100`, from the `#9` review.
  - `#101`–`#112`, from the `#12` reviews and the impeccable critique.
