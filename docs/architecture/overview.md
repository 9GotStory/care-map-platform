# Architecture overview

Care Map is the Incident Map of Song district (ADR-0046, ADR-0047, ADR-0048): a read-only copy of the Ministry's population data, the people staff add, the location of houses, the Risk Areas and Evacuation Places the District Health Office enters, and a map to look at when something happens. This page says what stands in the code today. **All of it is to be removed and built again from the starter template (ADR-0048). The plan is settled (ADR-0049); the removal waits for the Product Owner's instruction.** The overview of the earlier product is `docs/archive/architecture-overview.md`.

## What the product needs

| Part | Where | State |
|---|---|---|
| Sign-in, accounts, roles and permissions | `src/worker/platform/authentication`, `accounts`, `authorization` | Built (ADR-0009, ADR-0020) |
| Audit Log, fail-closed | `src/worker/platform/audit` | Built (ADR-0029) |
| Subdistricts, villages, Service Units and Service Areas | `src/worker/modules/registry/master-data` | Built as data staff enter; to come from the source (ADR-0044) |
| Dwellings and their location | `src/worker/modules/registry` | Built for the earlier registry; to be made from the source's addresses |
| The map and the list beside it | `src/client/features/map` | Built over the district's boundaries, with no roads (OI-35) |
| Protected national IDs | `src/worker/modules/registry` | Built in part (ADR-0022) |
| The Population Copy and the Source Update | none yet | Not built (`9GotStory/care-map#352`) |
| Health Volunteers from ThaiPHC | none yet | Not built (`9GotStory/care-map#352`) |
| Risk Areas and Evacuation Places | none yet | Not built (`9GotStory/care-map#352`) |
| The Incident Map screen | none yet | Not built; waits for a map background (OI-35, `9GotStory/care-map#352`) |

## What is built and not part of the product

Registration and the person page, memberships and ADL Assessments, the Care Network, the registration lifecycle and Data Disposition, the District Health Office work queues, the Flood Module (`src/worker/modules/flood`, `src/client/modules/flood`) and the PM2.5 Module (`src/worker/modules/pm25`, `src/client/modules/pm25`).

None of it is removed yet. ADR-0048 decides that it is removed, together with the parts in the table above (OI-76). Until the Product Owner instructs, it stays under test in `pnpm verify`, and no further work is done on it.

## Rules that still hold

Until the replacement: the structure of the code (ADR-0012 to ADR-0016), the automated architecture rules (`docs/architecture/rule-catalog.md`), Synthetic Data only (ADR-0018), no deployment from this repository (ADR-0036), and the three-stage sign-off before any real data (ADR-0034). After it, Synthetic Data only, the Real-Data Gate and no AI agent on a real person's record are carried over as they are, with the product documents and the PR Gate; the rest is decided again, and ADR-0049 says how: the template's structure, a Google sign-in Care Map runs, accounts with rights from the role, one Audit Log entry for one action, MapLibre GL JS for the map, in four steps.
