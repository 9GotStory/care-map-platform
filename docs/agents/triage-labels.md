# Triage Labels

The Matt Pocock engineering skills speak in terms of five canonical triage roles. This file maps those roles to the actual label strings used in Care Map's issue tracker (`9GotStory/care-map`).

| Label in mattpocock/skills | Label in our tracker | Meaning                                  |
| -------------------------- | -------------------- | ---------------------------------------- |
| `needs-triage`             | `needs-triage`       | Maintainer needs to evaluate this issue  |
| `needs-info`               | `needs-info`         | Waiting on reporter for more information |
| `ready-for-agent`          | `ready-for-agent`    | Fully specified, ready for an AFK agent  |
| `ready-for-human`          | `ready-for-human`    | Requires human implementation            |
| `wontfix`                  | `wontfix`            | Will not be actioned                     |

When a skill mentions a role (for example, "apply the AFK-ready triage label"), use the corresponding label string from the **Label in our tracker** column and always pass `--repo 9GotStory/care-map`.

## Bootstrap & Remote Label Safety

- **Split Repository Contract (`ADR-0036`):** triage labels live exclusively in the Issue Target (`9GotStory/care-map`), never in `9GotStory/care-map-platform`, upstream starter templates, or `mattpocock/skills`.
- **No automatic remote creation during bootstrap:** repository setup, onboarding, or skill runs must never automatically create labels on any remote GitHub repository.
- **Explicit creation only with maintainer confirmation:** if a canonical triage label is missing in `9GotStory/care-map`, verify the target repository first and create it only when explicitly instructed by the maintainer:

  ```bash
  gh label create <name> --repo 9GotStory/care-map
  ```
