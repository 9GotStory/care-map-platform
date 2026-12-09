---
status: accepted
---

# Cloudflare Workers + D1 is the working target, kept behind ports, not an approved production platform

Research (`docs/research/cloudflare-hosting-for-thai-health-data.md`, read 2026-12-08) found that D1 has no Thailand storage option, only a best-effort `apac` location hint, that Cloudflare's data-localisation product is Enterprise-only with no Thai region, and that whether such storage counts as a cross-border transfer under the PDPC notifications is an open legal question. We therefore treat Cloudflare Workers + D1, on the `react-cf-d1-starter-template` foundation, as the `Working Target`: the platform we design and build against, using `Synthetic Data` only, until `Legal and Privacy Approval` (ADR-0010). It is not the approved production platform.

To keep a rejection from costing the domain work, the modular monolith uses a lightweight hexagonal (ports and adapters) structure. Domain and application layers must not depend on the Cloudflare SDK, `D1Database`, R2, KV, the Worker context or any runtime-specific API. Each domain owns its repository interfaces and business contracts; persistence, authentication, file storage, scheduling and other runtime services sit behind adapters where needed.

## Considered Options

- **Commit fully to Workers + D1 and await the legal answer:** Rejected because it stakes all the work on an answer we do not have.
- **Switch now to infrastructure hosted in Thailand:** Rejected because it abandons the template and the ThaiPHC Portal experience for a platform we have not confirmed a district office can obtain.

## Consequences

- Hono, parameterised raw SQL and Wrangler D1 migrations stay as the template has them. No ORM and no generic database abstraction is added; the port is the domain's repository interface, not a database-neutral query layer.
- Architecture fitness functions stop platform dependencies leaking into domain and application layers.
- Domain and application tests run without the Cloudflare runtime; integration tests run against real D1 in a test environment.
- The fallback architecture is Node.js + Hono + SQLite or PostgreSQL on approved infrastructure located in Thailand. No fallback adapter is built and two platforms are not maintained in V1.
- A D1 database is created with the `apac` location hint, which is never treated as evidence of data residency or PDPA compliance.
- Only `Synthetic Data` is used in development, staging and anywhere on Cloudflare until approval.
- The legal and PDPA questions go to the responsible officer during discovery, not after design.
- Production deployment and real-data import each sit behind a mandatory approval gate that cannot be passed automatically.
- If Cloudflare is not approved, the infrastructure ADR is revisited and only platform-dependent components change; the domain model, business rules and module contracts are kept as far as possible.
