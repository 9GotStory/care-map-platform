---
status: accepted
---

# The public dashboard shows only approved, precomputed statistics, and is off until approved

**Set aside by ADR-0046 (2026-12-25):** Care Map's product is the Incident Map, and the public dashboard is not part of it now. The decision is not reversed; what is built of it stays until OI-76 is decided.

The legacy system's home page is a public dashboard with no sign-in. It computes its figures live from patient rows through an unauthenticated endpoint, breaks them down by subdistrict with no suppression of small numbers, and lets an administrator define a metric or grouping over any column, including ones that identify a person. A subdistrict with one concentrator user at high flood risk tells the neighbours who that is, with no name shown. The new platform keeps a public dashboard, because dropping a capability should be a decision and not a side effect, but rebuilds how it works: the public sees only `Published Statistics` in a `Publication Snapshot` that was calculated in advance and passed a privacy check. It is disabled by default until `Legal and Privacy Approval`.

## Considered Options

- **No public page in V1:** Not chosen, but it is the fallback if publication is not approved.
- **A signed-in page for partner agencies:** Not chosen; it answers a different need.
- **Keep live, configurable metrics:** Rejected; that is the design that discloses by accident.

## Consequences

Architecture

- The public dashboard is a platform capability, not part of the registry. Each `Module` owns the definition and calculation of its own statistics.
- The public endpoint never reaches individual records, health-data tables or the registry's `Public Contract`.
- Adding a module does not publish its statistics. Metrics are declared statically, each with a metric ID, definition, version and `Publication Policy`.

Privacy

- Public reporting has its own `Processing Purpose`.
- Small-cell suppression and complementary suppression prevent values being worked back from totals. The risk of linking statistics across modules and across time periods is assessed.
- Suppression thresholds need `Legal and Privacy Approval`.
- The finest area is the subdistrict, and coarser where identification risk remains. Home coordinates, individual records and indirectly identifying data are never published.
- No dynamic query, arbitrary grouping or custom metric over database columns.
- `Suppressed`, `Unavailable` and zero are distinct; a suppressed value is never shown as zero.

Publication lifecycle

- Calculate → Privacy Validation → Publish. Only approved metrics under an approved policy publish automatically.
- A snapshot states the period it covers, its publication date and the policy version. Publication frequency and snapshot lifetime are defined.
- Publication can be withdrawn, with cache invalidation, when an error or privacy risk is found.
- If privacy validation fails, it fails closed and no new snapshot is published.

Security and verification

- Public routes are an explicit allow-list; every other route stays protected and denied by default (ADR-0020).
- Rate limiting and controls on resource consumption apply.
- Fitness functions and integration tests cover public-route isolation, unauthorised data access, small-cell disclosure and cross-metric inference.
- Development and staging use `Synthetic Data` only.

Deferred to product discovery and the legal and privacy review: the list of metrics, the screen design, the suppression thresholds and the publication frequency.
