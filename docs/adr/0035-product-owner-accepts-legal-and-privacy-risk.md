---
status: accepted
---

# The Product Owner accepts the legal and privacy risk in place of a written legal opinion

**Amended by ADR-0051 (2026-12-26):** the risk acceptance is extended to Care Map reading the real sources on the Operator's machine. It does not cover sending people's records to an AI provider.

**Amended by ADR-0044 (2026-12-25):** the Product Owner extends the risk acceptance to the Population Copy and to the source's passwords held as Worker secrets. The text below records the original decision.

ADR-0010 left the legal basis proposed until the organisation's legal or PDPA officer confirmed it, and ADR-0034 made `Legal and Privacy Approval` a condition of the Final Architecture Sign-off and of processing real data. On 2026-12-09 a request for that opinion was drafted (`docs/legal/pdpa-review-request.md`, covering OI-07 to OI-10). The same day the Product Owner decided not to send it. The Product Owner's position is that the District Health Office processes this data in the public interest, under its official mandate, for the benefit of the people of the district, and the Product Owner accepts the risk of proceeding without a written opinion.

**No written legal opinion has been obtained.** This record is a risk acceptance by the Product Owner and must never be cited as legal advice or as a confirmation by the PDPA officer.

## Decision

- The legal basis of ADR-0010 is adopted as the project's position on the Product Owner's authority:
  - general personal data is processed under public task or official authority (PDPA section 24(4));
  - health data is processed under an applicable exception of section 26 for public health and the protection of life;
  - consent is not a condition of registration.

  ADR-0010 is accepted on this basis.
- Wherever ADR-0010 and ADR-0034 require `Legal and Privacy Approval` for OI-08, OI-09 and OI-10, the requirement is met by this risk acceptance. The specific points:
  - Hosting on Cloudflare (ADR-0012) is accepted without a determination of whether it is a cross-border transfer under sections 28 and 29, and without a decision on the public-sector cloud standards.
  - The three points of OI-10 are accepted as they stand:
    - staff data processed by Cloudflare Access;
    - the identifier key held as a Worker secret rather than under customer-controlled key management;
    - the legacy system's existing use of Cloudflare Pages and Google Apps Script.
- The risk owner is the Product Owner on behalf of สสอ.สอง.

## What still holds

- **OI-07.** The organisation must still name the Data Controller, any Joint Controller, each Data Processor and the person responsible for PDPA. That is a fact to be stated, not a risk to accept, and the RoPA needs it. It now gates the Production Readiness Sign-off.
- **OI-11 to OI-17 keep their owners and gates:** RoPA and DPIA, retention, the Privacy Notice, Data Subject Requests, the rules for Emergency Access and Handoff Export, public reporting, and External Navigation. Where they name the Legal/PDPA officer, the Product Owner may decide them instead, recording each decision.
- **ADR-0018 is unchanged.** If the git-history snapshots hold real data, the person responsible for PDPA is still told (OI-02). A possible breach is not covered by this risk acceptance.
- **Every other gate of ADR-0034 stands.** These are the Production Readiness Sign-off, module activation (ADR-0015) and dashboard publication (ADR-0021). Until then: Synthetic Data only.
- **Every technical safeguard stands:** deny-by-default authorization, identifier encryption, the fail-closed Audit Log, purpose declarations per module, and no external services by default.

## Considered Options

- **Send the request and wait for a written opinion:** Not chosen by the Product Owner; the draft is kept as a record.
- **Leave ADR-0010 proposed and keep the gate:** Not chosen; the Product Owner chose to own the risk.

## Consequences

- The Final Architecture Sign-off no longer waits on a legal opinion. It still requires the technical spikes, endorsed health criteria and no unresolved architecture blocker.
- If a regulator, a complaint, a breach or a later legal review finds the processing or the hosting not permitted, the project changes course at that point. For the hosting, that means the fallback of ADR-0012 (infrastructure located in Thailand), and the cost of that change is accepted now.
- This decision is revisited:
  - before the platform holds data beyond what ADR-0001 to ADR-0034 describe;
  - before any new module or data source is activated with real data;
  - if Thai guidance on health data in foreign clouds changes.
