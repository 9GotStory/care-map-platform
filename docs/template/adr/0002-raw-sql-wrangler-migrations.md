# Raw SQL with Native Wrangler D1 Migrations

Status: accepted (Wrangler commands replaced by `cf` in [ADR-0004](./0004-cloudflare-config-and-cf-cli.md))

We access Cloudflare D1 using parameterized raw SQL inside thin typed repository modules and manage schema changes with native Wrangler SQL migrations (`migrations/*.sql`), rather than adopting an ORM. This keeps the Base Template zero-bloat, avoids codegen or schema-sync build steps, and makes queries and migrations transparent to both engineers and AI agents.

## Considered Options

- **Raw SQL + Native Wrangler D1 Migrations (Selected):** Zero extra runtime dependencies, direct SQLite control, no codegen step, and native compatibility with local Miniflare and remote D1 migrations.
- **Drizzle ORM:** Provides schema-as-code and compile-time query typing, but introduces ORM dependencies, migration generation tooling, and an abstraction layer that every downstream project may not want.

## Consequences

- Type safety between SQL queries and TypeScript models relies on explicit repository types and Worker+D1 integration tests rather than ORM-inferred schemas.
- Downstream projects that outgrow raw SQL can still introduce Drizzle later without undoing a prior ORM abstraction.
