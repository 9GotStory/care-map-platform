# Issue tracker: GitHub (Split Repository Contract)

Care Map uses a **Split Repository Contract** (`ADR-0036`):

- **Issue Target (Issues, Specs, Sub-Issues, Blocking Dependencies, Labels):** `9GotStory/care-map`
- **PR Target (Platform Code, Branches, Pull Requests):** `9GotStory/care-map-platform`

All issues and specs are managed through the `gh` CLI against `9GotStory/care-map`. In commits and pull requests inside `9GotStory/care-map-platform`, refer to issues as `9GotStory/care-map#<n>`.

> **Offline Verification Gate invariant:** Issue tracking lives strictly in `9GotStory/care-map` with **no** local markdown issue fallback (so ticket state never fragments outside GitHub, per `ADR-0018` and `ADR-0036`). Developing, testing, building, and passing `pnpm verify` (including `pnpm arch` and `pnpm test:workflow`) remain **100% offline** and require zero network or issue-tracker access.

## Target Repository Safety Rules

- **Verify before operating:** before any GitHub Issues, Labels, or PR operation, check `git remote -v` and `gh repo view --json nameWithOwner` so you know which repository the working directory resolves to (`9GotStory/care-map-platform`).
- **Explicit `--repo` targeting on every Issue and Label command:** always pass `--repo 9GotStory/care-map` on every `gh issue` and `gh label` command, and use literal `repos/9GotStory/care-map/...` paths in `gh api` calls, so the working directory's remote (`care-map-platform`) never misroutes reads or writes.
- **Explicit PR target:** open and merge pull requests only against `9GotStory/care-map-platform` (never against `9GotStory/care-map`).
- **Never write to the wrong repository:** never file issues or create labels in `9GotStory/care-map-platform`, upstream starter template repositories (`9GotStory/react-cf-d1-starter-template`), `9GotStory/fedora-handbook`, or `mattpocock/skills`.
- **No automatic remote mutation during setup:** repository setup or bootstrap must never automatically create GitHub Issues or Labels on a remote repository.

## Conventions (Issues in `9GotStory/care-map`)

- **Create an issue**: `gh issue create --repo 9GotStory/care-map --title "..." --body "..."`. Use a heredoc for multi-line bodies.
- **Read an issue**: `gh issue view <number> --repo 9GotStory/care-map --json number,title,body,labels,comments`.
- **List issues**: `gh issue list --repo 9GotStory/care-map --state open --json number,title,body,labels,comments --jq '[.[] | {number, title, body, labels: [.labels[].name], comments: [.comments[].body]}]'` with appropriate `--label` and `--state` filters.
- **Make an issue a sub-issue of a parent**: `gh issue create --repo 9GotStory/care-map --parent <parent> ...`, or `gh issue edit <parent> --repo 9GotStory/care-map --add-sub-issue <child>` afterwards (`gh` 2.94+). Older `gh`: `gh api --method POST repos/9GotStory/care-map/issues/<parent>/sub_issues -F sub_issue_id=<child-db-id>` (numeric database id, as in **Blocking** below). Without sub-issues, put `Part of #<parent>` at the top of the child body.
- **Blocking**: GitHub's **native issue dependencies**, the canonical, UI-visible representation. Add an edge with `gh issue create --repo 9GotStory/care-map --blocked-by <n>,<n> ...` or `gh issue edit <child> --repo 9GotStory/care-map --add-blocked-by <blocker>` (`gh` 2.94+). Older `gh`: `gh api --method POST repos/9GotStory/care-map/issues/<child>/dependencies/blocked_by -F issue_id=<blocker-db-id>`, where `<blocker-db-id>` is the blocker's numeric **database id** (`gh api repos/9GotStory/care-map/issues/<n> --jq .id`, _not_ the `#number` or `node_id`). Where dependencies aren't available, fall back to a `Blocked by: #<n>, #<n>` line at the top of the child body. A ticket is unblocked when every blocker is closed.
- **Count open blockers**: `gh api repos/9GotStory/care-map/issues/<n> --jq .issue_dependencies_summary.blocked_by` (open blockers only; `0` means startable). `gh issue view <n> --repo 9GotStory/care-map --json blockedBy` also lists closed blockers, so filter it: `--jq '[.blockedBy.nodes[] | select(.state == "OPEN")] | length'`.
- **Comment on an issue**: `gh issue comment <number> --repo 9GotStory/care-map --body "..."`.
- **Apply / remove labels**: `gh issue edit <number> --repo 9GotStory/care-map --add-label "..."` / `--remove-label "..."`.
- **Close**: post the explanation with `gh issue comment <number> --repo 9GotStory/care-map --body "..."`, then `gh issue close <number> --repo 9GotStory/care-map`. On an already-closed issue, `gh issue close <number> --repo 9GotStory/care-map --comment` drops the comment and still exits `0`.

## Pull requests as a triage surface

**PRs as a request surface: no.** _(Set to `yes` if this repo treats external PRs as feature requests; `/triage` reads this flag.)_

When set to `yes`, PRs live in `9GotStory/care-map-platform` and use the `gh pr` equivalents with explicit `--repo 9GotStory/care-map-platform`:

- **Read a PR**: `gh pr view <number> --repo 9GotStory/care-map-platform`, then `gh pr view <number> --repo 9GotStory/care-map-platform --comments` (off a TTY, `--comments` prints only the comments, not the body), and `gh pr diff <number> --repo 9GotStory/care-map-platform` for the diff.
- **List external PRs for triage**: `gh api --paginate 'repos/9GotStory/care-map-platform/pulls?state=open' --jq '.[] | select(.author_association | IN("OWNER","MEMBER","COLLABORATOR") | not) | {number, title, author: .user.login, author_association, labels: [.labels[].name]}'`.
- **Comment / label / close**: `gh pr comment <number> --repo 9GotStory/care-map-platform`, `gh pr edit <number> --repo 9GotStory/care-map-platform --add-label`/`--remove-label`, `gh pr close <number> --repo 9GotStory/care-map-platform`.

Because Issues live in `9GotStory/care-map` and PRs live in `9GotStory/care-map-platform`, always disambiguate bare numbers by context (`gh issue view <n> --repo 9GotStory/care-map` for tickets/specs; `gh pr view <n> --repo 9GotStory/care-map-platform` for pull requests).

## When a skill says "publish to the issue tracker"

Create a GitHub issue in `9GotStory/care-map` using `gh issue create --repo 9GotStory/care-map ...`.

## When a skill says "fetch the relevant ticket"

Read it from `9GotStory/care-map` as in **Read an issue** above.
