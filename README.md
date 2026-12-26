# Care Map

The Incident Map of สำนักงานสาธารณสุขอำเภอสอง: a map that staff open when something happens, to see who lives in the area, who is moved first and where to. Built on Cloudflare Workers + D1, Hono, React, Tailwind CSS v4 and shadcn/ui, from the starter template [`9GotStory/react-cf-d1-starter-template`](https://github.com/9GotStory/react-cf-d1-starter-template).

**Status:** step 1 of 4 (ADR-0049). The application has a home page, a health page and `GET /api/health`; there is no sign-in, no data and no map yet. `Synthetic Data` only. Nothing is deployed from this repository.

## Start here

- [PRODUCT.md](./PRODUCT.md) — what Care Map is and for whom.
- [GLOSSARY.md](./GLOSSARY.md) — the domain language.
- [docs/architecture/decision-index.md](./docs/architecture/decision-index.md) — the decisions, in force and archived; [open items](./docs/architecture/open-items.md) beside it.
- [AGENTS.md](./AGENTS.md) and [CODING_STANDARDS.md](./CODING_STANDARDS.md) — how to work here.
- Issues and specs live in [`9GotStory/care-map`](https://github.com/9GotStory/care-map/issues); the Spec is `9GotStory/care-map#352`.

## Commands

Prerequisites: Node.js 26 and pnpm. No Cloudflare account and no `.dev.vars` are needed.

```bash
pnpm install
pnpm dev        # local Worker + SPA on http://localhost:5173 (PORT=<port> for another)
pnpm verify     # the Verification Gate: types, lint, format, tests, build; offline
```

| Command                                         | What it does                                                           |
| ----------------------------------------------- | ---------------------------------------------------------------------- |
| `pnpm test:client` / `pnpm test:worker`         | Client, shared and script tests / Worker tests against an in-memory D1 |
| `pnpm db:migrate:local` / `pnpm db:reset:local` | Apply the migrations to the local D1 / wipe it and apply them again    |
| `pnpm cf-typegen`                               | Regenerate `.cloudflare/types/` from `cloudflare.config.ts`            |
| `pnpm format`                                   | Format with Prettier                                                   |

`cf` acts on the **remote** Cloudflare account unless told otherwise: pass `--local`.

## Origin

Started on 2026-12-09. On 2026-12-26 the repository's contents were replaced by the starter template at `f6c5b6e93a25136faf8510c4a7af3b255db2db89` (MIT; see [LICENSE](./LICENSE)). The earlier code is under the tag `before-rebuild`, and its documents are in [docs/archive/](./docs/archive/README.md).
