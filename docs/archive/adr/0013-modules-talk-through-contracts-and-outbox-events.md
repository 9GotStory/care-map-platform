---
status: accepted
---

# Modules talk through public contracts and outbox-delivered events, in one direction

**Amended by ADR-0043 (2026-12-24):** the platform's own check of the Geographic Scope asks the registry's Public Contract for the subdistrict codes held without an authorization context, before anyone is signed in. The text below records the original decision and still governs every other query and command.

Neither reference repository shows module communication: the starter template is one `app.ts`, and in the ThaiPHC Portal the `sync` and `quality` folders import each other's internals in a cycle. Here the `Vulnerable Person Registry` is the `Core Module`, under the same boundary and data-ownership rules as any other. Dependency runs one way: a `Feature Module` may depend on the Core Module's `Public Contract`; the Core Module never depends on a Feature Module; Feature Modules never call each other's internal services or repositories or write each other's tables.

There are two kinds of communication. Synchronous queries and commands go through a `Public Contract` when a result is needed at once. `Domain Events` are recorded in a transactional outbox in the same atomic transaction as the change they describe and are delivered at least once to statically registered subscribers. The platform layer, not the registry, owns the dispatcher, the subscription registry, delivery tracking and the `Lifecycle Coordinator`, so a new module subscribes without the registry changing.

## Considered Options

- **Let the registry call modules directly:** Rejected because every new module would require a change to the registry.
- **Dispatch events in the same request and fail the registry change if a handler fails:** Rejected because a broken module could then block recording a death.
- **An external broker, Cloudflare Queues or event sourcing:** Rejected for V1; a D1-backed outbox with a scheduler adapter is enough at this scale and keeps the platform portable (ADR-0012).

## Consequences

Contracts

- A `Public Contract` has a typed interface, an error contract and a backward-compatibility policy. Every query and command carries the authorization context of ADR-0009.

Events

- An event has an event ID, event type, schema version, aggregate ID, aggregate version and occurred-at time. Handlers must be idempotent and tolerate events that arrive twice, out of order, or as a result of a retrospective correction.
- An event payload carries only what is necessary, and no health data or personal identifiers beyond that.
- A `Domain Event` states a fact and by itself obliges nobody. A `Lifecycle Command` obliges every module concerned to act and confirm.
- The two are used together where a fact creates a duty. Confirmation of a death is a `Domain Event` owned by the registry; the platform's `Lifecycle Coordinator` then sends a `Lifecycle Command` to every module concerned, including a `Suspended` module and any module with a `Lifecycle Obligation` outstanding, and each ends its active enrollment and confirms (ADR-0008). `Data Disposition` remains a `Lifecycle Command` (ADR-0011).
- A `Lifecycle Command` travels by the same transactional outbox, with idempotency, retry and delivery tracking, as an event.
- For `Data Disposition` the responsibilities divide in the same way: the registry coordinates the disposition of a person's data as a process and performs its own final step (ADR-0011, ADR-0014), while the platform's `Lifecycle Coordinator` delivers the command and tracks each module's confirmation.

Reliability and consistency

- A handler failure never rolls back a registry transaction that succeeded. Delivery status is kept per event and subscriber, with bounded retries, backoff, and a review of failed deliveries.
- Recording a handler's effect and its idempotency record is one atomic operation.
- Optimistic concurrency control or database constraints prevent races and stale writes. No event is produced unless the data change really happened, including when a conditional update matches no row.
- Eventual consistency is accepted for ordinary coordination. For death, revoked permissions and data disposition there is an immediate safety guard: the latest state is checked with the Core Module before the action is allowed. For a death this means the latest `Vital Status`, for as long as a module has yet to act on its `Lifecycle Command`.
- `Data Disposition` counts as complete only when every affected module has confirmed and verification has passed.

Reading

- Lists, maps and reports use batch queries, pagination and field projection, and avoid N+1 queries.
- V1 keeps no copy of registry data in a Feature Module. A `Historical Snapshot` is allowed only where the correctness of history or a report needs it, under a retention policy.

Verification

- Architecture fitness functions and integration tests cover module boundaries, atomicity, event delivery, retry, idempotency, authorization and module isolation.
