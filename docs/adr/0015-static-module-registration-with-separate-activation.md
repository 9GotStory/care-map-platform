---
status: accepted
---

# Modules are registered statically, and activation is a separate, approved step

The starter template has no notion of adding a module: routes are one chain in `app.ts`, the client's types are inferred from that chain, and screens are hard-coded in `App.tsx`. Here every `Module` exports a typed `Module Manifest` and is registered by a direct import in one composition root. There is no dynamic plugin loading and no runtime module discovery in V1, so the compiler, the fitness functions and the Hono RPC client types see every module at build time. Adding a module must not require changing the registry's internal code or its database schema.

Code registration, deployment and activation are three separate things. A `Module Activation Status` (`Not Activated`, `Activated`, `Suspended`, `Retired`) decides whether a module may operate; deploying or updating a module never activates it. The module state is called `Activated`, not "active", so it is not confused with the `Active` registration status of a `Person`.

## Considered Options

- **A dynamic plugin engine, or installing modules from an admin screen:** Rejected for V1; two or three modules do not justify it, and it would lose build-time checking and the typed client.
- **Treat deployment as activation:** Rejected because a new module must not gain the use of registry data without review (ADR-0010).

## Consequences

Manifest

- A module has a `Module ID` that does not change with its display name. The manifest is a declarative contract: no business logic, secrets or personal data.
- It declares, as relevant: dependencies, public contracts, table ownership, routes, navigation, permissions, event subscriptions, lifecycle handlers, scheduled jobs and the `Processing Declaration`.
- Backend and frontend manifests are separate, following the runtime boundary, and agree through the `Module ID` and shared metadata.

Activation

- A new module starts `Not Activated`. Becoming `Activated` requires the `Purpose and Legal Basis Review`, a security review, migration verification and approval by an authorised person.
- Approval is tied to a version of the `Processing Declaration`; a significant change of purpose or data scope needs a new review.
- Activation status is checked on the server on every path, not by hiding menus or pages. If it cannot be determined, access is denied.

Lifecycle

- `Not Activated`: no access to real personal data and no normal operation.
- `Suspended`: user-facing operations and normal scheduled jobs stop, but `Lifecycle Obligations` continue. Its lifecycle handlers get task-specific access only, not general read access to the registry. A confirmed death and `Data Disposition` are never skipped because a module is switched off: each reaches the module as a `Lifecycle Command` from the platform's `Lifecycle Coordinator`, which covers `Suspended` modules and any module with an obligation outstanding (ADR-0013).
- `Retired`: only after disposition is verified and pending events and `Retention Holds` are checked. A module is not removed from the composition root before its obligations are complete.
- Every state transition has business rules, approval and an audit trail. Suspending or retiring a module changes no registry data and stops no other module.

Enforcement

- Compile-time validation and CI fitness functions check manifest completeness; duplicate module IDs, table prefixes, routes and permission namespaces; dependency direction and cycles; and lifecycle handlers appropriate to the data and duties of each module.
- Integration tests cover activation bypass, a suspended module's lifecycle, retirement safety, and adding a module without changing the registry.
- A module development guide and a minimal example module are to be written as the standard for future modules.
