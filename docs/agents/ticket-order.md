# Ticket order

Which ticket to start next. The issue tracker's blocking edges (`docs/agents/issue-tracker.md`, **Blocking**) are the source of truth; this file holds the rules for choosing among the startable tickets and a dated snapshot of the order they give.

## Rules

A ticket is **startable** when it has no open blocker. Among startable tickets, pick in this order:

1. **Critical path first.** The critical path is the longest chain of open blocking edges; a day lost on it is a day lost on the whole plan.
2. **Then fan-out.** The ticket that blocks the most open tickets unlocks the most work.
3. **Tracer bullets open their track.** Each spec's tracer bullet goes before the rest of that spec's tickets.
4. **A small fix-up ticket** (a review decision, a follow-up) fits between two feature tickets. It overtakes the critical path only when it closes a safety or real-data gap.

**Parallel work** runs in at most two git worktrees (`AGENTS.md`, Multi-Agent & Worktree Safety): one follows the critical path, the other takes an off-path ticket from the same wave. Merges stay one at a time, since merge protection is not enforced on this repository (ADR-0028).

## Recomputing the order

Recompute whenever a ticket closes or a blocking edge changes. For each open ticket, list its open blockers:

```bash
gh issue view <n> --repo 9GotStory/care-map --json blockedBy \
  --jq '[.blockedBy.nodes[] | select(.state == "OPEN") | .number]'
```

A ticket's **wave** is 0 when it has no open blocker, and otherwise one more than its highest-wave blocker. Tickets in one wave do not block each other.

## Snapshot (2026-12-10, after #10 closed)

The critical path (`*`) runs #11 → #12 → #24 → #27 → #28 → #29 → #30 → #32 → #46.

| Wave | Tickets |
|---|---|
| 0 | #11\* #9 #26 |
| 1 | #12\* #41 |
| 2 | #24\* #13 #14 #15 #16 #17 #42 #43 #53 |
| 3 | #27\* #18 #19 #20 #49 #55 |
| 4 | #28\* #21 #23 #44 #54 #56 #57 #60 |
| 5 | #29\* #22 #25 #31 #33 #34 #39 #45 #50 #61 |
| 6 | #30\* #35 #37 #38 #40 #47 #48 #52 #58 #59 #62 |
| 7 | #32\* #36 #51 #63 |
| 8 | #46\* |

- Highest fan-out: #12 (7), then #20, #21 and #28 (5 each), then #17, #22, #24, #26, #29 and #55 (4 each).
- Tracer bullets: #12 (registry), #27 (Flood), #41 (PM2.5), #53 (Work Queues).
- Next on the critical path: #11, #12, #24, #27, #28. The second worktree takes #9 (with #11, it unblocks #12), then #26, #41, then #17, #15 and #16, which together unblock #20.
- Fix-up tickets from triage, to fit between feature tickets (rule 4): the ADR-0041 change (one System Administrator), #75 with #76 (ADR-0040; before real data), #69, #70, #71, #72, #74.
