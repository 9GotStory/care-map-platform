---
status: accepted
---

# A Deployment's Geographic Scope is fixed for the life of its data

**Amends ADR-0032**, which made the `Geographic Scope` deployment configuration but did not say what happens when the configuration and the data already held disagree. Adding a subdistrict outside the configured district was refused, but reading master data listed every subdistrict held. A scope changed under existing data would still have listed the old district's subdistricts and villages, and let them into a `Service Area`. It also **amends ADR-0013** for one query, below. On 2026-12-13, in triage of 9GotStory/care-map#100, the Product Owner decided that a Deployment's Geographic Scope never changes for the life of its data.

## Decision

- **One Deployment serves one district for as long as it holds data.** Another district gets its own Deployment (ADR-0032); an existing one is never re-pointed.
- **Master data outside the scope means the Deployment is misconfigured.** When registry master data holds a subdistrict of another district, every request is refused as for any other configuration problem: the generic message and a correlation ID in the browser, and the mismatch, named by administrative codes only, in the Operational Log. The Modules' scheduled jobs do not run either.
- **An empty registry, or one entirely inside the scope, passes.**
- **The check asks the registry without an AuthorizationContext.** The platform asks for the subdistrict codes held through the registry's Public Contract, never its tables. It asks before anyone is signed in, so there is no context to carry. The answer is administrative codes, which say nothing of any `Person`, and only the composition root may ask. Every other query and command still carries a context (ADR-0013, rule BEH-062).

## Considered Options

- **Hide the out-of-scope data and keep serving:** Not chosen. Every query of every Module would have to filter by district, one that forgot would show the wrong district's data, and the people registered there would disappear from view with nobody told.
- **Leave it as it was:** Not chosen. A mistyped district code would go unnoticed until someone put a village of the wrong district into a Service Area.

## Consequences

- A scope that fits is remembered per isolate, so master data that arrives outside the application, such as a restored database, is noticed only by isolates started after it. A mismatch is checked again on every request.
- Master data is append-only, so a mismatch is put right by correcting the configuration or restoring the right database, not by deleting subdistricts.
- The outbox dispatcher still delivers due events, as it does under any other configuration problem.
- Moving a Deployment to another district is not supported.
- Rule BEH-058 is extended to cover this decision, and rule BEH-062 names the one query without a context.
