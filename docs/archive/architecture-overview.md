# Architecture Overview

A summary of the target architecture of the replatformed Care Map, derived from ADR-0001 to ADR-0034 at the closeout of architecture discovery, which was formally closed on 2026-12-08 (OI-58). It adds no decision. Where this document and an ADR disagree, the ADR governs. Terms in `code style` are defined in `GLOSSARY.md`.

**Status.** Provisional architecture baseline (ADR-0034). Nothing described here is built. Cloudflare Workers + D1 is a `Working Target`, not an approved production platform (ADR-0012). ADR-0010 was accepted on 2026-12-09 by the Product Owner's risk acceptance, without a legal opinion (ADR-0035). Every architecture rule is Planned (`docs/architecture/rule-catalog.md`).

## 1. What the system is

A multi-hazard health platform for the Song District Public Health Office. It keeps one `Vulnerable Person Registry` and lets hazard modules plan care for the people they follow. It is a greenfield rebuild; the legacy system is a business reference and the source of a one-off data migration (ADR-0019, ADR-0026).

It is not a register of the whole district population, not a medical record system (ADR-0001), not multi-tenant (ADR-0032) and, in V1, not usable offline (ADR-0030).

## 2. Shape

A modular monolith, to be built on a pinned snapshot of `react-cf-d1-starter-template` once adoption is unblocked (ADR-0012, ADR-0017), with a lightweight ports-and-adapters structure inside each module. The template's own decision to run as a single Worker is one of the template ADRs to be adapted at adoption (OI-55).

```mermaid
flowchart TB
  subgraph Feature["Feature Modules"]
    Flood["Flood"]
    PM25["PM2.5"]
  end
  subgraph Core["Core Module"]
    Registry["Vulnerable Person Registry"]
  end
  subgraph Platform["Platform"]
    Auth["Authentication adapter"]
    Authz["Authorization service"]
    Audit["Audit service"]
    Outbox["Outbox, dispatcher, delivery tracking, Lifecycle Coordinator"]
    Sched["Scheduler adapter"]
    Crypto["Cryptographic service"]
    Import["Shared import foundation"]
    Public["Public dashboard"]
    Config["Deployment configuration"]
  end
  Flood -->|Public Contract| Registry
  PM25 -->|Public Contract| Registry
  Flood --> Platform
  PM25 --> Platform
  Registry --> Platform
  Outbox -.->|Domain Events, Lifecycle Commands| Flood
  Outbox -.->|Domain Events, Lifecycle Commands| PM25
```

Dependency runs one way (ADR-0013):

- A `Feature Module` may depend on the `Core Module`'s `Public Contract`.
- The `Core Module` depends on no `Feature Module` and does not know which exist.
- `Feature Modules` never depend on each other.
- Solid arrows are compile-time dependencies. Dotted arrows are deliveries at run time, which the platform makes to statically registered subscribers; they are not dependencies of the registry on a module.

## 3. Inside a module

The ADRs fix these points and leave the detailed layering to implementation:

- Domain and application layers do not depend on the Cloudflare SDK, `D1Database`, R2, KV, the Worker context or any runtime-specific API (ADR-0012).
- Each domain owns its repository interfaces and business contracts. Persistence, authentication, file storage, scheduling and other runtime services sit behind adapters where needed (ADR-0012).
- The `D1Database` binding appears only in infrastructure and the composition root (ADR-0014).
- Hono, parameterised raw SQL and Wrangler D1 migrations stay as the template has them; there is no ORM and no generic database abstraction (ADR-0012).
- A module is used from outside only through its `Public Contract` (ADR-0013).

## 4. How modules communicate

Two kinds (ADR-0013):

- **Queries and commands**, synchronous, through a typed `Public Contract` with an error contract and a compatibility policy. Each carries the caller's authorization context.
- **`Domain Events`**, written to a transactional outbox in the same atomic transaction as the change, then delivered at least once to idempotent handlers. A handler failure never rolls back the change that produced the event.

A `Lifecycle Command` differs from an event: every module concerned must act and confirm. It is sent by the platform's `Lifecycle Coordinator` through the same outbox, with idempotency, retry and delivery tracking, and it reaches `Suspended` modules too (ADR-0013, ADR-0015).

Every module carries two `Lifecycle Obligations` for as long as it holds data about a person:

- **A confirmed death.** The confirmation is a `Domain Event` owned by the registry; a `Lifecycle Command` then has each module end its active enrollment and confirm. History is kept, and correcting a mistaken record never reopens an enrollment automatically (ADR-0008).
- **`Data Disposition`**, a `Lifecycle Command`. The registry coordinates the disposition of a person's data as a process; the `Lifecycle Coordinator` delivers the command and tracks confirmations. It is complete only when every module has confirmed and verification has passed (ADR-0011, ADR-0013, ADR-0014).

For death, revoked permissions and data disposition, the latest state is checked with the `Core Module` before an action is allowed; elsewhere eventual consistency is accepted. V1 uses no external broker, no Cloudflare Queues and no event sourcing.

## 5. Data

- One D1 database per environment (ADR-0014). This is logical isolation, not a security boundary.
- Every table has exactly one owner, shown by a prefix and an ownership declaration. No module reads, writes, joins or builds a view over another's tables.
- No foreign key and no cascade crosses a module boundary. Modules refer to each other's records by stable IDs (`Person ID`, `Dwelling ID`) and check them through the `Public Contract`.
- A single global migration sequence; each migration has one owner and touches only its tables.
- V1 keeps no copy of registry data in a `Feature Module`, apart from a `Historical Snapshot` where history or a report needs one.
- Every `Person Identifier` is encrypted field by field and found through a keyed blind index (ADR-0022).

## 6. Registration and activation

Each module exports a typed `Module Manifest` and is registered by a direct import in one composition root; there is no dynamic loading (ADR-0015). A manifest declares dependencies, contracts, table ownership, routes, navigation, permissions, event subscriptions, lifecycle handlers, scheduled jobs, `Import Profiles` and its `Processing Declaration`.

Registered code is not an operating module. `Module Activation Status` is `Not Activated`, `Activated`, `Suspended` or `Retired`; a module starts `Not Activated`, and deployment never activates it. A `Suspended` module still meets its `Lifecycle Obligations`.

## 7. The registry in brief

| Concept | Decision | ADR |
|---|---|---|
| `Person` | In the registry for holding, or having held, a `Vulnerability Membership`. One permanent `Person ID`, independent of any document number. | 0001, 0006 |
| `Person Identity` and `Person Identifier` | Kept apart; identifiers optional, of several types, never invented, never auto-merged. | 0006 |
| `Dwelling` and `Residence` | A dwelling is a place with one location; a residence is a person living there for a period. No household. | 0003, 0004 |
| `Care Network` | Caregivers and health volunteers, with roles and history. "No caregiver" differs from "not recorded". | 0003 |
| `Care Responsibility` | At most one `Primary Responsible Unit` and any `Supporting Care Units`; explicit, with `Transfer`; grants no access by itself. | 0007 |
| `Health Profile` | Shared health facts: `Health Assessments` and `Medical Device Dependency`. | 0003, 0005 |
| `Dependency Level` | Always derived from the `ADL Assessment`. Bed-bound and home-bound are `Vulnerability Groups`; socially active is not. | 0005 |
| `Vulnerability Group` and `Vulnerability Membership` | Owned by the registry, hazard-agnostic, with source and history. | 0002 |
| `Registration Status` and `Vital Status` | Two independent facts that replace the legacy `hidden` flag. No hard delete in normal use. | 0008 |

## 8. The first two feature modules

**Flood (ADR-0023).** Assesses the `Dwelling`, not the person (`Flood Exposure Assessment`). Enrols by vulnerability, device dependency and exposure. Calculates `Evacuation Priority` per person, and records `Evacuation Status` within a declared `Flood Event`. Owns `Evacuation Plan` and destination.

**PM2.5 (ADR-0024, ADR-0025).** Follows individually only people with a confirmed health need (`Individual Monitoring`) and serves everyone else through `Area-based Protection`, which needs no `Person` record. GISTDA is the single air-quality provider in V1, behind an adapter. A missing or old reading is `Unavailable` or `Stale`, never good air. A `PM2.5 Episode` is detected by the system and confirmed by a person.

In both, the module owns its `Module Enrollment`, `Enrollment Criteria` and `Hazard Risk Assessment`. `Not Enrolled`, `Not Assessed` and `Low Risk` are three different states, and no assessment defaults to safe (ADR-0002).

## 9. Security and privacy

| Concern | Decision | ADR |
|---|---|---|
| Authentication | Cloudflare Access with Google and MFA, behind an adapter; the Worker verifies the token on every protected request, failing closed. | 0020 |
| Accounts | Care Map's own `User Accounts`; passing Access grants nothing. | 0020 |
| Authorization | Deny by default; a `Permission` has four dimensions (action, organisation, module, field); one central service; checked on the server on every request. | 0009 |
| Emergency | `Emergency Access` is break-glass, limited and reviewed. Outside parties receive a `Handoff Export` only. | 0009 |
| Audit | A platform `Audit Log` in D1, separate from operational logs; sensitive actions fail closed if it cannot be written. | 0029 |
| Identifiers | Field-level encryption; masked by default; reveal and search are separate permissions. | 0022 |
| Purpose | Every module makes a `Processing Declaration`; a new module gains no data until its review passes. | 0010 (accepted by risk acceptance, 0035) |
| Retention | Per data category; disposition coordinated by the registry; anonymization or permanent deletion after approval. | 0011 |
| Public data | Only approved, precomputed, suppressed statistics; off by default. | 0021 |
| Outside services | Denied by default in browser and server; an `External Service Registry`; `External Navigation` off by default. | 0031 |

Field-level encryption with Worker secrets does not make data inaccessible to Cloudflare and is not evidence of compliance with cross-border transfer rules (ADR-0022).

## 10. Deployment

- One `Deployment` serves one district; the district is configuration, not code (ADR-0032), and never changes for the life of its data (ADR-0043).
- Three environments: local, staging and production, each with its own configuration, database, secrets and authentication. Local and staging use `Synthetic Data` only. Production is not provisioned until `Legal and Privacy Approval` (ADR-0028). Real personal data is processed only after that approval, the Production Readiness Sign-off and every approval specific to the module or feature (ADR-0034).
- Staging deploys only from CI, after the verification gate and secret scan pass for the same commit. Production is deployed by the `Operator`, never automatically. An AI agent never deploys and never runs remote database operations.
- Recovery: D1 Time Travel first, then an encrypted, operator-held `Recovery Set`. Data that has been through `Data Disposition` is never brought back from a backup; the `Disposition Record` is used for that check before service resumes (ADR-0011, ADR-0030).
- The Cloudflare free tier is the target; no paid service is switched on automatically.
- Fallback if Cloudflare is not approved: Node.js + Hono + SQLite or PostgreSQL on approved infrastructure in Thailand, changing only platform-dependent components. It is not built in V1 (ADR-0012).

## 11. Enforcement

Architecture rules are automated checks of three kinds, Dependency, Declaration and Behaviour, each with a positive and a negative test, run by `pnpm verify` and CI (ADR-0016). Exceptions live in a central registry; there is no inline suppression. On this private repository under GitHub Free the merge gate cannot be enforced technically today; the deployment gate can (ADR-0028).

## 12. Deliberately left out

**Rejected as a design:** multi-tenancy (ADR-0032); live or configurable public metrics (ADR-0021); cross-module foreign keys (ADR-0014).

**Not in V1:** dynamic plugin loading or installing modules from an admin screen; a database per module; an external message broker or event sourcing; a fallback platform adapter; cross-district reporting; an offline mode; a second air-quality provider; direct integration with external health systems; a generic ETL platform; third-party analytics or CDNs; accounts for health volunteers, caregivers or outside agencies; secondary infrastructure or failover.
