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

## Snapshot (2026-12-13, recomputed live before `#96` Final Closeout after `#92`–`#95` closed)

Live query against `9GotStory/care-map` (`80` open issues total: `5` open Specs `#1`–`#4`, `#91`; `1` Governance acceptance ticket `#96`; `53` V1 feature tickets under `Specs #1–#4`; `8` `ready-for-agent` fix-up tickets; `13` `needs-triage` follow-ups).

### Active Governance Track (`Spec #91`)

`#92`, `#93`, `#94`, and `#95` are closed. Only `#96` remains open at Wave 0 (`0` open blockers) to record final Two-Layer Acceptance Verification evidence on `9GotStory/care-map#91` for Product Owner Final Acceptance.

| Wave | Tickets |
| --- | --- |
| 0 | `#96*` |

- `#96` has `0` open blockers and `0` open downstream blockers; once `#96` closes and `#91` receives PO Final Acceptance, the V1 Feature Track resumes immediately.

### V1 Feature Track (`Specs #1–#4`, 53 open tickets — ready to resume after `#91`)

The critical path (`*`) runs `#9 → #12 → #24 → #27 → #28 → #29 → #30 → #32 → #46`.

| Wave | Tickets |
| --- | --- |
| 0 | `#9*` `#26` `#41` |
| 1 | `#12*` `#42` `#43` |
| 2 | `#13` `#14` `#15` `#16` `#17` `#24*` `#49` `#53` |
| 3 | `#18` `#19` `#20` `#27*` `#55` |
| 4 | `#21` `#23` `#28*` `#44` `#54` `#56` `#57` `#60` |
| 5 | `#22` `#25` `#29*` `#31` `#33` `#34` `#39` `#45` `#50` `#61` |
| 6 | `#30*` `#35` `#37` `#38` `#40` `#47` `#48` `#52` `#58` `#59` `#62` |
| 7 | `#32*` `#36` `#51` `#63` |
| 8 | `#46*` |

- Highest fan-out (open V1 blockers): `#12` (7), then `#20`, `#21`, and `#28` (5 each), then `#17`, `#22`, `#24`, `#26`, `#29`, and `#55` (4 each).
- Tracer bullets: `#12` (registry), `#27` (Flood), `#41` (PM2.5 — Wave 0), `#53` (Work Queues).
- Next recommended tickets once `#96` closes and `#91` is accepted: `#9` on the primary worktree (critical path `#9 → #12 → #24 → #27 → #28`). The optional second worktree takes `#26` (fan-out 4) and `#41` (Wave 0 off-path, unlocking `#42`, `#43`, and `#53`), then `#17`, `#15`, and `#16`, which together unblock `#20`.

### Standalone Fix-Up & Triage Queue

- Ready fix-up tickets (`ready-for-agent`, rule 4 — 8 open): `#77` (ADR-0041, one System Administrator), `#75` and `#76` (ADR-0040; before real data), `#69`, `#70`, `#71`, `#72`, `#74`.
- Untriaged follow-up issues (`needs-triage` — 13 open): `#78`–`#90` (awaiting `/triage`).
