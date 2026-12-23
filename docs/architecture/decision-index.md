# Architecture Decision Index

The architecture decision records of the Care Map replatforming. Architecture discovery was formally closed on 2026-12-08 (OI-58) with ADR-0001 to ADR-0034; ADR-0035 onwards were accepted after the closeout. The status line below gives the current count. Each line states the decision in brief; the ADR itself governs. Open items are listed in `docs/architecture/open-items.md`.

**Statuses:** 43 recorded: 42 accepted, and ADR-0038 superseded by ADR-0041. ADR-0010 was accepted by the Product Owner's risk acceptance (ADR-0035), not by a legal opinion. Two accepted ADRs describe work that has not started or is not finished: ADR-0017 (template adoption, not started; amended by ADR-0036 to a new repository and by ADR-0042 for the v1.3.1 governance baseline) and ADR-0018 (real data found on 2026-12-09; remediation of this repository pending, OI-02).

## Registry domain

| ADR | Title | Status | Decision in brief |
|---|---|---|---|
| [0001](../adr/0001-vulnerable-person-registry.md) | The central registry is a Vulnerable Person Registry | Accepted | The registry holds people with at least one vulnerability membership; not an ADL patient list, not a population register, not a medical record. |
| [0002](../adr/0002-registry-owns-vulnerability-modules-own-enrollment.md) | The registry owns vulnerability; each module owns its enrollment and risk assessment | Accepted | Groups and memberships belong to the registry; enrollment, criteria and hazard risk assessment belong to modules. Not enrolled, not assessed and low risk are distinct. |
| [0003](../adr/0003-residence-and-care-network-in-registry-evacuation-in-flood.md) | Residence and Care Network live in the registry; evacuation planning lives in Flood | Accepted | Where a person lives and who cares for them are shared registry facts; device dependency is a health fact; evacuation belongs to Flood. |
| [0004](../adr/0004-dwelling-not-household.md) | People who live together share a Dwelling, and there is no Household | Accepted | A dwelling is one physical place with one location; correction, relocation and merge are separate operations; no automatic merge. |
| [0005](../adr/0005-dependency-level-derived-from-adl-assessment.md) | Dependency Level is derived from the ADL Assessment, and ติดสังคม is not a Vulnerability Group | Accepted | The level always follows the score under approved criteria; conflicting legacy values go to review. |
| [0006](../adr/0006-person-id-independent-of-identifiers-no-automatic-merge.md) | Person ID is independent of identity documents, and people are never merged automatically | Accepted | A system-generated permanent ID; identifiers optional and never invented; merges only by an authorised person. |
| [0007](../adr/0007-care-responsibility-is-explicit-and-separate-from-access.md) | Care Responsibility is explicit, shared between units, and separate from access | Accepted | One primary unit and any supporting units; transfer is deliberate; the district office is never the default; unassigned is a real state. |
| [0008](../adr/0008-registration-lifecycle-and-vital-status-replace-hidden.md) | A registration lifecycle and a separate vital status replace `hidden` | Accepted | Two independent, reasoned statuses; death ends every active enrollment; absence from a file changes nothing; no hard delete. |

## Privacy and access

| ADR | Title | Status | Decision in brief |
|---|---|---|---|
| [0009](../adr/0009-deny-by-default-authorization-in-four-dimensions.md) | Authorization is deny-by-default, has four dimensions, and is separate from where a user works | Accepted | Three kinds of user in V1; permissions by action, organisation, module and field; break-glass emergency access; handoff export for outsiders. |
| [0010](../adr/0010-legal-basis-and-declared-purposes.md) | Processing rests on public task, not consent, and every module declares its purpose | Accepted (risk acceptance, ADR-0035) | Legal basis adopted without a legal opinion; every module makes a processing declaration; legal and privacy approval is a mandatory gate. |
| [0011](../adr/0011-retention-by-category-with-coordinated-disposition.md) | Retention is set per data category, and the registry coordinates disposition of a person's data | Accepted | No single period; anonymization or permanent deletion after human approval; retention holds are bounded. No numbers set. Amended by ADR-0037. |
| [0020](../adr/0020-cloudflare-access-authenticates-care-map-accounts-authorize.md) | Cloudflare Access proves who the caller is; Care Map's own accounts decide what they may do | Accepted | Access with Google and MFA behind an adapter; approved accounts only; revocation effective on the next request. |
| [0021](../adr/0021-public-dashboard-from-approved-precomputed-statistics.md) | The public dashboard shows only approved, precomputed statistics, and is off until approved | Accepted | Static metrics, snapshots, small-cell suppression, explicit public route allow-list. |
| [0022](../adr/0022-field-level-encryption-for-person-identifiers.md) | Person Identifiers are encrypted field by field, searched by blind index, and revealed only on purpose | Accepted | Mandatory baseline in V1; does not make data inaccessible to Cloudflare. |
| [0029](../adr/0029-audit-log-is-separate-from-operational-logs-and-fails-closed.md) | The Audit Log is a platform record separate from operational logs, and sensitive actions fail closed without it | Accepted | Central audit service; no values or identifiers stored; append-only; separate viewer permission. |
| [0031](../adr/0031-external-services-are-denied-by-default.md) | Contact with outside services is denied by default, in the browser and on the server | Accepted | External service registry, application-wide CSP, self-hosted assets; external navigation off by default. Map provider not chosen. |
| [0037](../adr/0037-a-pending-sign-in-is-kept-for-seven-days.md) | A Pending Sign-in is kept for seven days, then deleted without review | Accepted | Amends ADR-0011 for this one category: staff sign-in data of someone not yet approved binds for seven days from the last sign-in, then is permanently deleted automatically. |
| [0038](../adr/0038-guarded-grants-need-a-second-system-administrator.md) | Guarded grants need a second System Administrator | **Superseded by ADR-0041** | Giving or restoring system_administrator or audit_viewer, by access change, reactivation or linking a sign-in, is a Grant Request another System Administrator approves; stale requests cannot be approved; the first ones are seeded by the Operator. |

## Platform and structure

| ADR | Title | Status | Decision in brief |
|---|---|---|---|
| [0012](../adr/0012-cloudflare-is-a-working-target-behind-ports.md) | Cloudflare Workers + D1 is the working target, kept behind ports, not an approved production platform | Accepted | Ports and adapters; synthetic data only until approval; a named fallback, not built. |
| [0013](../adr/0013-modules-talk-through-contracts-and-outbox-events.md) | Modules talk through public contracts and outbox-delivered events, in one direction | Accepted | The registry is the core module; one-way dependency; transactional outbox; at-least-once, idempotent delivery. Amended by ADR-0043 for one query. |
| [0014](../adr/0014-one-database-with-table-ownership-and-no-cross-module-keys.md) | One D1 database per environment, with owned tables and no cross-module foreign keys | Accepted | Logical isolation by ownership; references by stable ID; one global migration sequence. |
| [0015](../adr/0015-static-module-registration-with-separate-activation.md) | Modules are registered statically, and activation is a separate, approved step | Accepted | Typed manifests in one composition root; four activation states; a suspended module keeps its lifecycle obligations. |
| [0016](../adr/0016-fitness-functions-and-verification-gates.md) | Architecture rules are automated, tested both ways, and gate every merge and deployment | Accepted | Three kinds of rule; a rule catalog; no inline suppression; fail closed. Merge gate not enforceable today (see 0028). |
| [0028](../adr/0028-environments-and-deployment-gates-under-github-free.md) | Three isolated environments, with the deployment gate as the one gate GitHub can enforce today | Accepted | Local, staging, production; production not provisioned until approval; operator-run production deployment. |
| [0030](../adr/0030-online-only-v1-with-operator-controlled-recovery.md) | V1 is online-only, recovers through Time Travel and operator-held Recovery Sets, and stays on the free tier | Accepted | No offline mode; handoff export for continuity; quota monitoring. No frequencies or targets set. |
| [0032](../adr/0032-one-deployment-per-district-with-configurable-geographic-scope.md) | One deployment serves one district, and the district is configuration, not code | Accepted | No multi-tenancy; geographic scope from deployment configuration; service units as registry master data. Amended by ADR-0043. |
| [0043](../adr/0043-a-deployments-geographic-scope-is-fixed-for-the-life-of-its-data.md) | A Deployment's Geographic Scope is fixed for the life of its data | Accepted | Amends ADR-0032 and, for one query, ADR-0013: registry master data holding a subdistrict of another district means the deployment is misconfigured, and every request is refused; nothing is hidden or moved. |
| [0033](../adr/0033-data-enters-by-screens-or-declared-import-profiles.md) | Data enters through the screens or through declared Import Profiles, under the same rules | Accepted | Shared import foundation with the migration tool; static profiles; no arbitrary mapping. |

## Feature modules

| ADR | Title | Status | Decision in brief |
|---|---|---|---|
| [0023](../adr/0023-flood-assesses-dwellings-and-tracks-evacuation-per-event.md) | Flood assesses dwellings, calculates priority per person, and records evacuation within declared events | Accepted | Exposure, priority and evacuation status are three things; a flood event is declared, not drawn. No levels or formulas set. |
| [0024](../adr/0024-pm25-monitors-individuals-by-health-need-and-protects-the-rest-by-area.md) | PM2.5 monitors individuals with a confirmed health need and protects everyone else by area | Accepted | Individual monitoring plus area-based protection; age or pregnancy alone never enrols. |
| [0025](../adr/0025-gistda-is-the-single-air-quality-provider-in-v1.md) | GISTDA is the single air-quality provider in V1, behind an adapter | Accepted | Single provider, extensible by design; stale or unavailable is never good air; episodes confirmed by a person; terms of use checked before any live connection. |

## Programme

| ADR | Title | Status | Decision in brief |
|---|---|---|---|
| [0017](../adr/0017-controlled-template-adoption-by-pinned-snapshot.md) | The starter template is adopted as a pinned snapshot inside the existing repository | Accepted; **not started** | Same repository, `replatform` branch, snapshot at commit `38f6549`, legacy code to `legacy/`. Amended by ADR-0036 and ADR-0042. |
| [0018](../adr/0018-git-history-privacy-investigation-before-adoption.md) | Suspect snapshots in git history are investigated by a person before any template adoption | Accepted; **result pending** | A person inspects two files locally; no rewrite or force push without specific approval. Its "Legacy production security" section is superseded by ADR-0019 where they differ. |
| [0019](../adr/0019-greenfield-replatforming-legacy-is-reference-only.md) | The replatforming is greenfield; the legacy system is a reference and a migration source only | Accepted | No legacy fixes in this project; findings go to a risk register; deferral is not acceptance. |
| [0026](../adr/0026-migration-by-exported-file-through-a-migration-tool.md) | Legacy data arrives as an exported file through a migration tool; nothing connects to the legacy system | Accepted | Operator-exported file; no connection or synchronisation; detailed plan later. |
| [0027](../adr/0027-project-specific-design-system.md) | Care Map gets its own PRODUCT.md and DESIGN.md; the existing DESIGN.md is legacy reference | Accepted | New design authority, written after Provisional Architecture Sign-off; handbook role matrix; WCAG 2.2 AA; no visual choices made yet. Amended by ADR-0042. |
| [0034](../adr/0034-three-stage-architecture-sign-off.md) | Sign-off has three stages, so work without real data can proceed while everything touching real data stays gated | Accepted | Provisional, Final and Production Readiness sign-offs. Real data needs legal and privacy approval, production readiness and each specific approval. |
| [0035](../adr/0035-product-owner-accepts-legal-and-privacy-risk.md) | The Product Owner accepts the legal and privacy risk in place of a written legal opinion | Accepted | Closes OI-08 to OI-10 by risk acceptance; OI-07 and OI-11 to OI-17 still hold; no real data before the other gates. |
| [0036](../adr/0036-new-platform-starts-in-a-new-repository.md) | The new platform starts in a new repository with a clean history | Accepted | Amends ADR-0017 and ADR-0018: real data in this history; documents move as files; OI-01 to OI-03 no longer gate development. Amended by ADR-0042. |
| [0039](../adr/0039-the-synthetic-data-label-turns-off-only-past-the-real-data-gate.md) | The Synthetic Data label turns off only in production past the Real-Data Gate | Accepted | Local and staging refuse `off`; production turns it off only with `REAL_DATA_GATE` naming the Legal and Privacy Approval and the Production Readiness Sign-off records; anything else shows the label. |
| [0040](../adr/0040-a-changed-processing-declaration-stops-a-module-until-approved.md) | A changed Processing Declaration stops a Module until it is approved, and pending parts do not block activation | Accepted | Every declaration change is a new version needing approval; until then the Module is Awaiting Re-approval (no normal work, Lifecycle Obligations continue); activation cites each of ADR-0015's reviews by kind; pending parts do not block it. |
| [0041](../adr/0041-one-system-administrator-grants-alone.md) | One System Administrator grants alone, their own account included | Accepted | Grants take effect at once and are audited; a System Administrator may change their own account; `module_activation_approver` is grantable; the last System Administrator cannot be removed; supersedes ADR-0038 and amends ADR-0009 and ADR-0020. |
| [0042](../adr/0042-global-first-multi-agent-and-frontend-design-baseline.md) | Global-First Multi-Agent & Frontend Design Baseline adopted with Care Map delivery overrides | Accepted | `AGENTS.md` is Layer 2 SSOT, `CLAUDE.md` is `@AGENTS.md`, `docs/agent-workflow.md` is Layer 3 read-on-demand workflow (Proportional Discovery + Strict Care Map Delivery), unified shared PR Gate (Claude hook + Codex/Antigravity preflight CLI), Local D1 Runtime test seams; amends ADR-0017, ADR-0027 and ADR-0036 by reference. |

## Related documents

- `GLOSSARY.md` — the domain language used by every ADR.
- `docs/architecture/overview.md` — the target architecture in one place.
- `docs/architecture/rule-catalog.md` — the architecture rules that enforce these decisions.
- `docs/architecture/open-items.md` — what is unresolved, who owns it and which gate it blocks.
- `docs/architecture/phase-handoff.md` — handoff to product and design discovery.
- `docs/legacy/security-risk-register.md` and `docs/legacy/feature-parity-checklist.md` — what the legacy system leaves behind.
- `docs/research/` — research notes on Cloudflare hosting, PM2.5 sources and thresholds, and the GISTDA integration in the PA Dashboard.
