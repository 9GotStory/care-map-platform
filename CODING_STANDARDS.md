# Coding Standards

Concise engineering standards enforced across this repository (used by contributors and `/code-review`).

## TypeScript & Runtime Boundaries

- **Strict TypeScript everywhere**: `strict: true`, `noUncheckedIndexedAccess: true`, `noUnusedLocals`, `noUnusedParameters`, `verbatimModuleSyntax: true`.
- **No `any`**: prefer explicit types, `unknown` with Zod parsing, or inferred Hono RPC / D1 row types.
- **Respect runtime boundaries** (enforced by ESLint + split `tsconfig.*.json`):
  - `src/client/**` — browser/React only; may import `type { AppType }`, and the route types a Module exports for its own Hono RPC client (such as `type { MasterDataRoutes }`), from `src/worker/app.ts` only inside `src/client/lib/api.ts`.
  - `src/worker/**` — Cloudflare Worker runtime only; never import React or browser DOM modules.
  - `src/shared/**` — runtime-agnostic Zod schemas and domain types only; never import `react`, `hono`, `client`, or `worker`.
- **Keep `worker-configuration.d.ts` synced**: run `pnpm cf-typegen` after changing `wrangler.jsonc`.

## Worker API & Error Contract

- **Validate at the boundary**: validate all incoming payloads with Zod (`@hono/zod-validator`) using schemas in `src/shared/schemas/`.
- **Uniform JSON error envelope**: every `/api/*` error (400, 404, 500, 503) must return `{ error: { code: ErrorCode, message: string, details?: unknown } }`. A new code is added to `ERROR_CODES` in `src/shared/schemas/error-code.ts` first.
- **Keep `/api/*` isolated from SPA fallback**: never remove `run_worker_first: ["/api/*"]` in `wrangler.jsonc`.
- **Security baseline**: keep `secureHeaders()` enabled on `/api/*` and never leak stack traces or internal SQL details in responses.

## Cloudflare D1 & Migrations

- **Parameterized Raw SQL only**: bind all dynamic values with `.bind(...)`; never interpolate user input into SQL strings.
- **No ORM without an ADR**: do not add an ORM unless an accepted ADR supersedes `docs/template/adr/0002-raw-sql-wrangler-migrations.md`.
- **Expand-and-contract migrations**: keep `migrations/*.sql` additive and backward-compatible across deployments; never edit an already-applied migration.

## React Client, TanStack Query & shadcn/ui

- **Zero-codegen boundaries**: keep React Router in Library mode and API calls on Hono RPC (`hc<AppType>`).
- **Server state in TanStack Query**: define reusable `queryOptions` and mutation hooks per feature under `src/client/features/<domain>/`, or for a Module's screens under `src/client/modules/<moduleId>/` (`ADR-0015`).
- **UI primitives**: place shadcn/ui primitives under `src/client/components/ui/` and add new ones via `pnpm dlx shadcn@latest add ...`.
- **Accessible forms**: provide labels (`<label>` or `aria-label`); a save failure is the shared `SaveFailure`, which takes the focus as a `role="group"` named by its first line (an error that leaves the focus where it is uses `role="alert"`); and a save button is the shared `SaveButton`, which refuses presses with `aria-disabled` while its mutation is pending, so the keyboard focus is not dropped (9GotStory/care-map#26).
- **Project design system**: honor the committed `DESIGN.md` (`ADR-0027`), `PRODUCT.md`, and `docs/design/` screen briefs (obtain explicit Product Owner approval before adding a new UI surface or deviating beyond approved tokens/briefs); keep `.impeccable/` runtime artifacts ignored across Git, ESLint, and Prettier (`DEC-023`); and keep all `playwright-cli` UI screenshot evidence `Synthetic Data`-only (`ADR-0018`) and uncommitted (`DEC-023`).

## Testing, Security & Git Hygiene

- **Offline-first Verification Gate**: `pnpm verify` must pass 100% offline with zero Cloudflare credentials or `.dev.vars`.
- **Test Worker + D1 with real SQLite**: write API/repository integration tests under `src/worker/*.test.ts` using `@cloudflare/vitest-plugin` (migrations auto-apply in-memory).
- **Never commit secrets**: keep `.dev.vars` gitignored; Gitleaks must pass cleanly.
- **Git conventions**: Trunk-based short-lived branches, Conventional Commits, squash merge into `main`.
