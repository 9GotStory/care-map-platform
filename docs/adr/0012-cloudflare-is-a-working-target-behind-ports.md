---
status: accepted
---

# Cloudflare Workers + D1 is the working target, kept behind ports, not an approved production platform

**Amended by ADR-0044 (2026-12-25):** a machine outside Cloudflare starts each step of a Source Update. The text below records the original decision.

**Clarified on 2026-12-24 (9GotStory/care-map#278):** the port a Module's event and lifecycle handlers are written against carries SQL over the Module's own tables, and stays so. See "The port of a Module's handlers" below. The rest of the text records the original decision.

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

## The port of a Module's handlers

Added on 2026-12-24 by the Product Owner's decision (9GotStory/care-map#278).

A handler of a `Domain Event` or a `Lifecycle Command` reads through a port that takes SQL, and returns the SQL statements that are its whole effect. "The port is the domain's repository interface" above does not ask for another interface between the two:

- The handler sees no database and no D1 type, which is what this ADR protects. The port runs only over the tables the Module's manifest declares (ADR-0014), so it is not a general way to the database.
- Ownership is checked on the SQL. A repository interface handed to each handler would need this same port beneath it: one more layer, and nothing gained in V1.
- It would not make the fallback to PostgreSQL much cheaper. The Modules' other repositories are written in SQLite's SQL too, and would change with it.

What goes with it:

- The SQL a handler uses stands in a repository file of its Module, as functions named for what they do in the domain. The handler holds only the decision. Review holds this; no rule checks it.
- That file names no D1 type (DEP-009), so it is apart from the repositories that are handed `D1Database`. Some SQL may look alike in the two.
- This is looked at again if Cloudflare is not approved, or if a database other than SQLite is chosen.
