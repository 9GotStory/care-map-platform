# Configure and Deploy with `cloudflare.config.ts` and the `cf` CLI

Status: accepted

`@cloudflare/vite-plugin` v2 no longer reads `wrangler.jsonc`: it requires `cloudflare.config.ts` and deploys through the `cf` CLI. We move the Base Template to v2 now and remove Wrangler, because the migration is unavoidable and every project created before it would have to migrate separately. This replaces the Wrangler tooling named in ADR-0001 and ADR-0002; their decisions (a single Worker, raw SQL migrations) are unchanged.

## Considered Options

- **Migrate now (Selected):** New projects start on Cloudflare's recommended toolchain, with typed configuration, a deploy that refuses a build made for another environment, and no committed 17,000-line type file.
- **Stay on v1 until a trigger:** v1 still receives patches and avoids early v2 changes, but each project created in the meantime inherits the migration.

## Consequences

- v2 is young: its first stable release was on 8 December 2026. Review Dependabot updates of `@cloudflare/vite-plugin` and `cf` with extra care, and try Staging before Production.
- `--mode` selects the environment and `CLOUDFLARE_ENV` is ignored. The modes are `staging` and `prod`; `production` stays local because Vite builds use it by default. Unknown modes throw, so a typo cannot silently build the local configuration.
- Workflows build once, check that output with Deployment Preflight, and deploy the same output with `cf deploy --prebuilt`.
- `cf` resource commands act on remote resources unless `--local` is passed, the opposite of Wrangler's D1 default. `cf d1` commands also identify a database only by its ID.
- `cf` has no equivalent of `wrangler d1 export`. Rollback relies on D1 Time Travel, which keeps 7 days of history on the Free plan.
- Worker types are generated into the ignored `.cloudflare/types/`, so `pnpm typecheck` generates them first.
