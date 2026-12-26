# Ticket order

Which ticket to start next. The live GitHub native blocking edges in `9GotStory/care-map` (`docs/agents/issue-tracker.md`, **Blocking**) are the sole source of truth.

## State (2026-12-26)

The tracker was reset with ADR-0046. Every issue open on that day was closed as not planned, the four earlier Specs (`#1` to `#4`) included, with a comment saying why; any of them can be reopened.

Three issues are open: **`#352`, Spec: Incident Map (V1)**, and its first two tickets, cut from the plan of ADR-0049:

- **`#353`**, the replacement of the repository's contents by the starter template (step 1). It has no blocker, and it starts only on the Product Owner's word, in a session of its own.
- **`#354`**, sign-in, accounts and the Audit Log (step 2), blocked by `#353`. Its open points are settled with the Product Owner when it begins.

The tickets of step 3 (the data) and step 4 (the map) are cut when their work arrives.

**Nothing is started without the Product Owner's instruction.** Do not start work from a closed issue.

## Rules, for when tickets exist again

A ticket is **startable** when it has no open blocker. Among startable tickets: the critical path first, then the ticket that unblocks the most, and a Spec's tracer bullet before the rest of its tickets. Parallel work runs in at most **two git worktrees** (`AGENTS.md`, Multi-Agent & Worktree Safety), and merges stay **one PR at a time**.
