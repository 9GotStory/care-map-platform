# Ticket order

Which ticket to start next. The live GitHub native blocking edges in `9GotStory/care-map` (`docs/agents/issue-tracker.md`, **Blocking**) are the sole source of truth.

## State (2026-12-25)

The tracker was reset with ADR-0046. Every issue open on that day was closed as not planned, the four earlier Specs (`#1` to `#4`) included, with a comment saying why; any of them can be reopened.

One issue is open: **`#352`, Spec: Incident Map (V1)**. It has no tickets yet. Its three slices are cut into tickets when the Product Owner resumes the work, and the way of working is to be agreed first.

**Nothing is startable.** Do not start work from a closed issue.

## Rules, for when tickets exist again

A ticket is **startable** when it has no open blocker. Among startable tickets: the critical path first, then the ticket that unblocks the most, and a Spec's tracer bullet before the rest of its tickets. Parallel work runs in at most **two git worktrees** (`AGENTS.md`, Multi-Agent & Worktree Safety), and merges stay **one PR at a time**.
