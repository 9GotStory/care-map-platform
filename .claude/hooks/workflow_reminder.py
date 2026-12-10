"""SessionStart hook (matcher: compact): puts CLAUDE.md's Workflow section back into context.

A compaction shortens the skills and instructions loaded earlier, so the workflow
can fade mid-task. The section is read from CLAUDE.md each time, so it has one
source of truth.
"""

import json
import os
import sys


def workflow_section(text: str) -> str | None:
    lines = text.splitlines()
    try:
        start = lines.index("## Workflow")
    except ValueError:
        return None
    end = next(
        (i for i in range(start + 1, len(lines)) if lines[i].startswith("## ")),
        len(lines),
    )
    return "\n".join(lines[start:end]).strip()


def main() -> None:
    root = os.environ.get("CLAUDE_PROJECT_DIR") or os.getcwd()
    try:
        with open(os.path.join(root, "CLAUDE.md"), encoding="utf-8") as handle:
            section = workflow_section(handle.read())
    except OSError:
        section = None
    if section is None:
        print("Workflow reminder: CLAUDE.md has no ## Workflow section.", file=sys.stderr)
        return
    print(
        json.dumps(
            {
                "hookSpecificOutput": {
                    "hookEventName": "SessionStart",
                    "additionalContext": (
                        "Context was compacted. The workflow below still binds; "
                        "announce the step you are in before continuing.\n\n" + section
                    ),
                }
            }
        )
    )


if __name__ == "__main__":
    main()
