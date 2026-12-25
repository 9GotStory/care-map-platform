---
status: accepted
---

# One D1 database per environment, with owned tables and no cross-module foreign keys

**Amended by ADR-0044 (2026-12-25):** the registry owns the Population Copy, and Person Merge no longer exists. The text below records the original decision.

"Domain-owned data model" could mean a database per module. We use one D1 database per environment in V1 instead, and make ownership a rule: every table has exactly one owner, a `Module` or a platform component, shown by a table prefix and an ownership declaration. A module may not read, write, join or create a view over another module's tables. We chose one database because a D1 `batch()` is a transaction on a single database, so the transactional outbox of ADR-0013 needs the change and its event in the same database, and because separate databases would each have their own restore point, making the restore rule of ADR-0011 harder to keep. This is logical isolation, not physical isolation and not a database-level security boundary.

There are no cross-module foreign keys and no cross-module cascades. Modules refer to each other's data only by stable IDs such as `Person ID` and `Dwelling ID`. A cascade would let the registry delete a module's rows directly, bypassing the disposition contract in which each module confirms; without a cascade, the foreign key would let a module block the registry.

## Considered Options

- **A database per module:** Rejected for V1 for the reasons above.
- **Cross-module foreign keys for integrity:** Rejected because they replace the lifecycle contract with database behaviour. D1 always enforces foreign keys, so they could not be relaxed later.
- **A generic database framework to mediate access:** Rejected as more than is needed (ADR-0012).

## Consequences

Ownership

- Outbox, audit and authorization are used only through a `Public Contract` or an authorised platform port. An atomic transaction that spans ownership boundaries goes through a transaction coordinator; no module writes another owner's table directly.
- The `D1Database` binding appears only in infrastructure and the composition root.

Referential integrity

- Inside a module, foreign keys, unique and check constraints and indexes are used as appropriate.
- Before creating or changing data that refers to another module's record, a module checks through the `Public Contract` that the record exists and is in an allowed state, and the race between that check and the write must be prevented, especially around `Person Merge` and `Data Disposition`.
- A periodic referential integrity check finds anomalous references and sends them to `Data Quality Review`. Orphan records are never deleted or changed automatically without a business rule that says so.

Disposition

- The registry coordinates person-level disposition as a process (ADR-0011), and the platform's `Lifecycle Coordinator` delivers the `Lifecycle Command` to the modules and tracks their confirmations (ADR-0013); each module disposes of its own data. Once person-level disposition starts, new references to that person must be prevented. The registry performs its final step only after every affected module has confirmed and verification has passed. A database cascade is never used in place of the lifecycle contract.

Migrations

- Every migration has one owner, a module or a platform component, and touches only that owner's tables. There is a single global migration sequence.
- An applied migration is never edited, moved or renamed. Changes that affect an existing contract use backward-compatible, expand-and-contract migrations.
- Migrations are tested on a fresh database and as an upgrade from the previous version.
- Before the layout is adopted, confirm that Wrangler and the template's offline verification both support it and order the files identically.

Enforcement

- Automated fitness functions in CI enforce module boundaries and table ownership, checking SQL statements, repository access and migration ownership.
- Integration tests cover cross-module references, concurrency, `Person Merge`, `Data Disposition` and migration safety.
