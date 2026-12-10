"""PreToolUse gate for `gh pr create` (CLAUDE.md, Workflow).

Denies opening a pull request until its body, read from --body-file, carries
the review the workflow requires: both code-review reports under `## Review`,
and, when the branch touches src/client/, the UI check (`impeccable` and a
`playwright-cli` browser check). Any other command passes untouched.
"""

import json
import shlex
import subprocess
import sys


def deny(reason: str) -> None:
    print(
        json.dumps(
            {
                "hookSpecificOutput": {
                    "hookEventName": "PreToolUse",
                    "permissionDecision": "deny",
                    "permissionDecisionReason": f"Workflow gate (CLAUDE.md): {reason}",
                }
            }
        )
    )
    sys.exit(0)


def creates_pr(words: list[str]) -> bool:
    return any(words[i : i + 3] == ["gh", "pr", "create"] for i in range(len(words)))


def body_file(words: list[str]) -> str | None:
    for i, word in enumerate(words):
        if word in ("--body-file", "-F") and i + 1 < len(words):
            return words[i + 1]
        if word.startswith("--body-file="):
            return word.split("=", 1)[1]
    return None


def touches_client(cwd: str) -> bool:
    changed = subprocess.run(
        ["git", "diff", "--name-only", "main...HEAD"],
        cwd=cwd,
        capture_output=True,
        text=True,
        check=False,
    )
    if changed.returncode != 0:
        return True  # Unknown: hold the stricter bar.
    return any(path.startswith("src/client/") for path in changed.stdout.splitlines())


def section(body: str, heading: str) -> str | None:
    """The text under a heading, up to the next heading of the same or higher level."""
    level = heading.split(" ", 1)[0]
    lines = body.splitlines()
    for start, line in enumerate(lines):
        if line.strip() == heading:
            rest = []
            for following in lines[start + 1 :]:
                marker = following.split(" ", 1)[0]
                if marker.startswith("#") and set(marker) == {"#"} and len(marker) <= len(level):
                    break
                rest.append(following)
            return "\n".join(rest)
    return None


def main() -> None:
    payload = json.load(sys.stdin)
    command = payload.get("tool_input", {}).get("command", "")
    try:
        words = shlex.split(command)
    except ValueError:
        words = command.split()
    if not creates_pr(words):
        return

    path = body_file(words)
    if path is None:
        deny("open the PR with --body-file so its review sections can be checked.")
    try:
        with open(path, encoding="utf-8") as handle:
            body = handle.read()
    except OSError:
        deny(f"cannot read the PR body file {path}.")

    review = section(body, "## Review")
    if review is None:
        deny("the PR body needs a `## Review` section with the code-review reports.")
    for axis in ("### Standards", "### Spec"):
        if section(review, axis) is None or not section(review, axis).strip():
            deny(f"`## Review` needs a non-empty `{axis}` report from code-review.")

    cwd = payload.get("cwd") or "."
    if touches_client(cwd):
        ui = section(body, "### UI")
        if ui is None or "impeccable" not in ui or "playwright-cli" not in ui:
            deny(
                "this branch changes src/client/: add a `### UI` section under `## Evidence` "
                "recording the impeccable critique and the playwright-cli browser check "
                "with its screenshot."
            )


if __name__ == "__main__":
    main()
