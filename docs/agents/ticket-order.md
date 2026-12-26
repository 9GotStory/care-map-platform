# Ticket order

Which ticket to start next. The live GitHub native blocking edges in `9GotStory/care-map` (`docs/agents/issue-tracker.md`, **Blocking**) are the sole source of truth.

## State (2026-12-26)

Open under **`#352`, Spec: Incident Map (V1)**, following the four steps of ADR-0049:

- Step 1, the replacement of the repository's contents by the starter template (`#353`), is done by the pull request that brought this text.
- **`#354`**, staff sign in with Google and anyone not entered is refused (step 2), is next. Its open points are settled with the Product Owner when it begins.
- **`#355`**, a System Administrator adds, changes and closes accounts (step 2), is blocked by `#354`.

The tickets of step 3 (the data) and step 4 (the map) are cut when their work arrives. The first ticket of step 3 also brings the accounts of Service Unit Staff, which name a Service Unit, and the recording of a look at people's data. A throwaway prototype of the map, outside this repository, may run beside any step.

Every issue from before ADR-0046 was closed as not planned on 2026-12-25.

**Nothing is started without the Product Owner's instruction.** Do not start work from a closed issue.

## Rules

A ticket is **startable** when it has no open blocker. Among startable tickets: the critical path first, then the ticket that unblocks the most, and a Spec's tracer bullet before the rest of its tickets. Parallel work runs in at most **two git worktrees** (`AGENTS.md`, Multi-Agent & Worktree Safety), and merges stay **one PR at a time**.
