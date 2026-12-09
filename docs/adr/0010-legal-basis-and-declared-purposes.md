---
status: accepted
---

# Processing rests on public task, not consent, and every module declares its purpose

**Accepted on 2026-12-09 by the Product Owner's risk acceptance (ADR-0035), not by a legal opinion.** No legal or PDPA officer has confirmed this position. Real personal data still waits for every other gate of ADR-0034.

Neither the legacy Care Map nor the ThaiPHC Portal states a legal basis, a privacy notice or a retention period anywhere. The candidate position is that general personal data is processed under public task / official authority, and health data under an applicable exception of PDPA section 26, so consent is not a condition of registration where another confirmed basis exists. We lean this way because a consent basis would exclude people who cannot give consent, who are the people the registry most exists to protect, and withdrawal would force the office to stop following someone still at risk.

The registry and every `Module` must make a `Processing Declaration`: `Processing Purpose`, legal basis, required data, authorised recipients and retention policy. Adding a module does not entitle it to registry data; it must pass a `Purpose and Legal Basis Review` before it is switched on. Purpose limitation and data minimisation are architectural requirements, not guidelines.

## Considered Options

- **Consent as the basis for registration:** Not preferred, for the reason above; kept open until legal review.
- **One platform-wide purpose covering all modules:** Rejected because it would let each new module widen the use of the data with nobody reviewing it.

## Consequences

- A `Privacy Notice` is versioned and its delivery status is recorded, separately from any consent. The model covers cases where the person cannot be told, including notifying a lawful representative where appropriate.
- `Emergency Access` and `Handoff Export` require a check of necessity, legal basis, recipient and data scope for each event. A hazard declaration alone is not enough.
- Research and any new purpose need separate consideration and approval, preferring data that cannot identify a person where that suits.
- `Data Subject Requests` are supported for the rights the law grants, with consideration, a recorded outcome and status tracking.
- The Data Controller, any Joint Controller, each Data Processor and the person responsible for PDPA must be named explicitly, not inferred from the organisation chart.
- A record of processing activities (RoPA) and a privacy risk assessment (DPIA) are to be produced.
- Cloudflare's cross-border data transfer position and data processing agreement must be checked before real personal data may be stored.
