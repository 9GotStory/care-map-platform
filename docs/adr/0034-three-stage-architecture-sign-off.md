---
status: accepted
---

# Sign-off has three stages, so work without real data can proceed while everything touching real data stays gated

**Amended by ADR-0051 (2026-12-26):** Care Map reads the real sources on the Operator's machine before the Real-Data Gate. The gate stands for every Deployment.

During discovery three gates were named but never defined, and read literally they deadlock: "Architecture Sign-off" blocks the PRD, tickets, template adoption and design discovery; "Final Architecture Sign-off" needs `Legal and Privacy Approval` first (ADR-0010); "Production Readiness Sign-off" needs merge protection and tested recovery (ADR-0028, ADR-0030). A single sign-off waiting on the legal reviewer would stop all work, against ADR-0012, which has us design and develop on the working target with `Synthetic Data` meanwhile. There are therefore three stages, and each name means one thing.

**The Product Owner approved the Provisional Architecture Sign-off on 2026-12-08, with ADR-0010 still proposed and every open item still blocking at its own gate.** The discovery phase was formally closed the same day, after a final independent review of the closeout documents found no critical finding and the discovery record was committed to a local branch (`f331450`); see OI-58.

## The three stages

1. **Provisional Architecture Sign-off.** The Product Owner accepts ADR-0001 to ADR-0033 as the architecture baseline, with ADR-0010 still proposed.
   - Allows: product and design discovery, technical spikes, specification, ticket planning, and development with `Synthetic Data`, each within the limits of the relevant ADR.
   - Template adoption stays blocked until the privacy review of ADR-0018 is closed.
   - Does not allow: production provisioning, production deployment, processing of real data, or activating a module with real data.
   - Accepting the baseline does not mean any fitness function or security control has been tested.
2. **Final Architecture Sign-off.** Requires all of:
   - `Legal and Privacy Approval` passed, and ADR-0010 accepted;
   - architecture-critical technical spikes concluded, and the ADRs they affect reviewed and approved;
   - health criteria endorsed by the person responsible for them;
   - no unresolved architecture blocker.
3. **Production Readiness Sign-off.** Requires all of:
   - mandatory fitness functions and quality gates actually verified;
   - merge protection technically enforceable;
   - security, privacy, UAT and accessibility verification passed;
   - capacity testing, backup and recovery, and a migration rehearsal passed;
   - RoPA, DPIA, operational runbooks and incident response ready;
   - no critical blocker before going live.
   - Module activation and publication of the public dashboard still need their own approvals under ADR-0015 and ADR-0021.

**Real data.** Processing real personal data requires all of: `Legal and Privacy Approval`, the Production Readiness Sign-off, and every approval specific to what is being done, such as a module's activation, publication of the public dashboard or a feature approval. No one of these stands in for another, and the Provisional and Final Architecture Sign-offs do not admit real data.

## Considered Options

- **One sign-off, after legal approval:** Rejected because it halts work that needs no real data.
- **Sign off the architecture once and treat legal approval as a later formality:** Rejected because the platform choice itself (ADR-0012) depends on that approval.

## Consequences

- An Open Items Register (`docs/architecture/open-items.md`) lists every unresolved matter with its owner, status, required evidence and the gate it blocks.
- The closeout also provides an architecture overview, a decision index and a handoff to product and design discovery, all derived from the ADRs. Where a closeout document and an ADR disagree, the ADR governs.
- No new architecture scope is added without need, and no approved decision is changed without the Product Owner.
- Repository governance at closeout: the documents are held on a local branch apart from `main`; nothing is committed without approval; nothing is pushed, merged or deployed; template adoption has not started; legacy production is not changed.
