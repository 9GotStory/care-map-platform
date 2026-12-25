---
status: accepted
---

# One deployment serves one district, and the district is configuration, not code

**Amended by ADR-0043 (2026-12-24):** the Geographic Scope never changes for the life of a Deployment's data; master data outside it means the Deployment is misconfigured, and every request is refused. The text below records the original decision.

**Amended by ADR-0044 (2026-12-25):** master data is copied from the source and is read-only in Care Map. The text below records the original decision.

The registry is for people in Song district (ADR-0001), but nothing so far said how many districts the system's structure supports, and that is hard to change later because it touches every table and every permission. The legacy system scatters "Song district" through its code: a default map centre, a boundary file name, the unit code `00588`, footer text. The ThaiPHC Portal uses one constant. The starter template has no notion of tenancy. We decided that one `Deployment` serves exactly one district. There is no multi-tenant architecture and no `tenant_id` on every table. Another district that wants the system gets its own deployment of the same codebase.

We chose this because a shared database would hold the health data of two organisations with different data controllers under one set of keys, where one faulty query exposes data across districts, and every permission would need a fifth dimension to test. Separate deployments give the strongest isolation at no added complexity in V1.

## Considered Options

- **Multi-tenant, with a tenant ID on every table:** Rejected for the reason above.
- **A single district hard-coded as in the legacy system:** Rejected because moving to another district would mean hunting through the code.

## Consequences

Geographic configuration

- The deployment configuration is the single reference for `Geographic Scope`. For Care Map the default is Phrae (54), Song district (5406).
- Organisation names and codes, the area boundary and map configuration are not scattered through source code.
- `Service Unit` and `Service Area` are master data owned by the registry, not hard-coded configuration.
- `Geographic Scope` is separate from module-specific configuration, and every `Module` uses the same scope through a defined public contract or configuration interface.

Isolation

- Each deployment has its own database, encryption keys, secrets, authentication and backups. No data is reachable across deployments automatically.
- The Data Controller and the `Legal and Privacy Approval` are considered separately for each organisation that adopts the system.

Verification

- A fitness function prevents a hard-coded geographic scope inside a module.
- The consistency of the deployment configuration is checked, failing closed.
- Tests run with a synthetic geographic configuration to prove the domain logic is not tied to Song district. No second district's system needs to be built or deployed to prove this.

V1 scope

- Song district only. No multi-deployment management, cross-district reporting or data federation. No screen for choosing or switching district.
- Extending to another district is considered when there is a real need.
