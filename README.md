# Care Map platform

The new Care Map for สำนักงานสาธารณสุขอำเภอสอง: a registry of vulnerable persons with Flood and PM2.5 modules, built on Cloudflare Workers + D1, Hono, React, Tailwind CSS v4 and shadcn/ui.

**Status:** foundation only. The application serves `GET /api/health` and a health screen. Synthetic Data only. The repository is not connected to any deployment (ADR-0036).

## Start here

- `GLOSSARY.md` — the domain language.
- `docs/adr/` — the architecture decisions (canonical); `docs/architecture/` holds the overview, rule catalog and open items.
- `PRODUCT.md` — what Care Map is: the Incident Map (ADR-0046, ADR-0047, ADR-0048).
- `DESIGN.md` and `docs/design/` — the approved visual direction and its specimen.
- `docs/archive/` — documents of the product before ADR-0046, for reference only.
- `AGENTS.md` — how to work in this repository.
- Issues and specs live in [`9GotStory/care-map`](https://github.com/9GotStory/care-map/issues).

## Commands

```bash
pnpm install
pnpm cf-typegen
cp .dev.vars.example .dev.vars   # local only: test sign-in, a synthetic Geographic Scope, office name and handle secret (never committed)
pnpm db:migrate:local && pnpm db:seed:local   # synthetic local accounts and master data
pnpm dev        # local Worker + SPA
pnpm verify     # the single gate: types, lint, format, tests, architecture rules, build
```

`pnpm verify` runs offline with no Cloudflare credentials and no `.dev.vars`. CI runs the same command. Without `.dev.vars`, `pnpm dev` refuses every request, as a deployment of `wrangler.jsonc` would.

### After a Processing Declaration version changes

The account fixture that `pnpm db:seed:local` applies activates Modules, each under a version of its Processing Declaration. `pnpm verify` fails when that version is not the one the Module's manifest declares. Seeding never changes a status history that is already there, so a Local D1 seeded before a manifest moved to a new version still holds the old one. To bring it to the new version, reset it and seed again:

```bash
pnpm db:reset:local && pnpm db:seed:local
```

The reset deletes everything in the Local D1, including what you entered through the screens.

## Origin

Started on 2026-12-09 from `react-cf-d1-starter-template` at commit `38f65498d384f5124069a432a0ec69b48ff53884` (MIT; see `LICENSE`), taken as files without history (ADR-0017, ADR-0036). The template's own ADRs, glossary and deployment guide are kept in `docs/template/`.
