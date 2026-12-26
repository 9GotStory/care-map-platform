# Coding Standards

Concise engineering standards enforced across this repository (used by contributors and `/code-review`). They are the starter template's, with Care Map's own rules added.

## TypeScript & Runtime Boundaries

- **Strict TypeScript everywhere**: `strict: true`, `noUncheckedIndexedAccess: true`, `noUnusedLocals`, `noUnusedParameters`, `verbatimModuleSyntax: true`.
- **No `any`**: prefer explicit types, `unknown` with Zod parsing, or inferred Hono RPC / D1 row types.
- **Respect runtime boundaries** (enforced by ESLint + split `tsconfig.*.json`):
  - `src/client/**` — browser/React only; may import types of the Worker's routes (`AppType`, `TestIdentityRoutes`) only inside `src/client/lib/api.ts`.
  - `src/worker/**` — Cloudflare Worker runtime only; never import React or browser DOM modules.
  - `src/shared/**` — runtime-agnostic Zod schemas and domain types only; never import `react`, `hono`, `client`, or `worker`.
- **Generated Worker types**: `.cloudflare/types/` is generated and ignored; run `pnpm cf-typegen` after changing `cloudflare.config.ts`.

## Worker API & Error Contract

- **Validate at the boundary**: validate all incoming payloads with Zod (`@hono/zod-validator`) using schemas in `src/shared/schemas/`.
- **Uniform JSON error envelope**: every `/api/*` error (400, 401, 403, 404, 409, 500, 503) must return `{ error: { code: string, message: string, details?: unknown } }` (`src/shared/schemas/api-error.ts`). The `message` may reach a screen, so it is in Thai.
- **Refused unless allowed**: a route goes after `requireOpenAccount` in `src/worker/app.ts`, so it needs an open `User Account`. Only the health route and the routes of the sign-in stand before it, and on a developer's machine and in tests the one that starts a `Source Update` from the synthetic source, which no deployed build holds.
- **Keep `/api/*` isolated from SPA fallback**: never remove `runWorkerFirst: ['/api/*']` in `cloudflare.config.ts`.
- **Security baseline**: keep `secureHeaders()` enabled on `/api/*`, keep `public/_headers` for static assets (Cloudflare does not apply it to Worker responses), and never leak stack traces or internal SQL details in responses.

## Cloudflare D1 & Migrations

- **Parameterized Raw SQL only**: bind all dynamic values with `.bind(...)`; never interpolate user input into SQL strings.
- **No ORM without an ADR**: do not add an ORM unless an accepted ADR supersedes template ADR-0002 (`docs/template/adr/0002-raw-sql-wrangler-migrations.md`).
- **Expand-and-contract migrations**: keep `migrations/*.sql` additive and backward-compatible across deployments; never edit an already-applied migration.

## React Client, TanStack Query & shadcn/ui

- **Zero-codegen boundaries**: keep React Router in Library mode and API calls on Hono RPC (`hc<AppType>`; the `Test Identity` has a client of its own, which no deployed build holds).
- **Server state in TanStack Query**: define reusable `queryOptions` and mutation hooks per feature under `src/client/features/<domain>/`.
- **Validate API responses**: parse every success response with a schema from `src/shared/schemas/` via `parseApiResponse` (`src/client/lib/api.ts`) before a query or mutation returns it; Hono RPC types describe what the Worker should send, not what arrived. Cover each response schema in `src/worker/*.test.ts` against real Worker output so the client never rejects a valid response.
- **UI primitives**: place shadcn/ui primitives under `src/client/components/ui/` and add new ones via `pnpm dlx shadcn@latest add ...`.
- **Screen text is Thai**: plain and polite, in the terms of `GLOSSARY.md`. Do not name the district or the office in code: they belong to the deployment's configuration (`ADR-0032`).
- **Project design system**: there is none until the map screen is designed (`ADR-0049`); use the template's stock components and tokens, and keep `.impeccable/` runtime artifacts ignored.
- **Accessible forms**: provide labels (`<label>` or `aria-label`), `role="alert"` for errors, and disable submit buttons while mutations are pending.

## Testing, Security & Git Hygiene

- **Offline-first Verification Gate**: `pnpm verify` must pass 100% offline with zero Cloudflare credentials or `.dev.vars`.
- **Test at the agreed seams** (`9GotStory/care-map#352`): every rule through the Worker's HTTP API against the Local D1 Runtime (`src/worker/*.test.ts`, migrations auto-apply), with an allowed and a refused case for a rule about who may do something; the client with the API stubbed, only for what the screen itself decides. Write no test below them. One exception: what the database itself refuses, such as a change to an `Audit Log` entry, is tested with SQL, because no route can show it.
- **`Synthetic Data` only** (`ADR-0018`): no fixture, test or screenshot holds a real person's data or a number that could be one.
- **Never commit secrets**: keep `.dev.vars` gitignored; Gitleaks must pass cleanly. Keep national IDs out of every response, log and Audit Log entry (`ADR-0049`).
- **Git conventions**: Trunk-based short-lived branches, Conventional Commits, squash merge into `main`.
