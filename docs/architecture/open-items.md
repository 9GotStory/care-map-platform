# Open Items Register

Every matter left unresolved by architecture discovery (ADR-0001 to ADR-0034), as of 2026-12-08. Items are grouped by subject, so the IDs within a section are not always consecutive. Each item has an owner, a status, the evidence that closes it, and the gate it blocks (ADR-0034).

**Owners** are roles, not named people:

- **Product Owner**: decides scope and accepts the product.
- **Operator**: approves and carries out operational actions (see `GLOSSARY.md`).
- **Legal/PDPA officer**: the organisation's legal or data-protection officer. Who this is has not been established (OI-07).
- **Health officer**: the person responsible for the health criteria concerned.
- **District Health Office**: the office as an organisation, for facts and permissions only it can supply.
- **Developer**: whoever builds the system, including AI agents working under the Product Owner.

**Blocking gates**

| Gate | Meaning |
|---|---|
| First push | Before any new branch is first pushed to GitHub. |
| Template Adoption | Before the starter template is brought in, or before its adoption is recorded as complete (ADR-0017). |
| Specification | Before the PRD for the feature concerned can be completed. |
| Final Architecture Sign-off | Stage 2 of ADR-0034. |
| Production Readiness Sign-off | Stage 3 of ADR-0034. |
| Module Activation | Before the named module may be Activated (ADR-0015). |
| Dashboard Publication | Before the public dashboard may publish (ADR-0021). |
| Feature approval | Before the named feature may be switched on. |
| Discovery closure | Before architecture discovery is formally closed (ADR-0034). |
| None | Blocks nothing: either outside the replatforming project (ADR-0019, ADR-0026) and recorded so it is not lost, or closed. |

All items are **Open** unless the status says otherwise. Two items are closed: OI-53, at the level of the architecture decision, and OI-58.

## Privacy investigation and repository

| ID | Item | ADR | Owner | Status | Required evidence | Blocking gate |
|---|---|---|---|---|---|---|
| OI-01 | Inspect the two non-empty browser snapshots in git history and classify them. | 0018 | Operator | Closed 2026-12-09: real personal data (classified by the Product Owner; result in ADR-0018) | Classification recorded in ADR-0018 (real data / test data / no personal data), with who checked and when. | Template Adoption |
| OI-02 | If real data is found: notify the PDPA officer, establish the scope of access, and decide and verify remediation. | 0018 | Operator, Legal/PDPA officer | Open; active since 2026-12-09 (OI-01 found real data); needs the person responsible for PDPA (OI-07); runs in parallel, does not gate development (ADR-0036) | PDPA officer's assessment; approved remediation verified; commit SHA mapping if history is rewritten. | Remediation of the legacy repository |
| OI-03 | Check the Cloudflare Pages Git integration and prevent preview deployment of new branches. | 0017 | Operator | Open; applies to the legacy repository only (ADR-0036) | Pages build settings recorded; confirmation that a non-`main` branch does not build or deploy. | Any new branch pushed to the legacy repository |
| OI-04 | Decide how merge protection becomes technically enforceable (GitHub plan or other means). | 0016, 0028 | Product Owner | Open; GitHub Pro not approved in this round | Required status checks enforced on the protected branch, shown by a refused merge. | Production Readiness Sign-off |
| OI-05 | Legacy Security Risk Register: consider the five findings proposed for a separate task (L-01 to L-05) and record any risk acceptance explicitly. | 0019 | Product Owner | Open | A decision per finding: separate remediation task approved, or risk accepted by the responsible person. | None |
| OI-59 | Stopping service on, and retiring, the legacy system. ADR-0026 makes this separate work outside the scope of building the new system. | 0026 | Product Owner, Operator | Open; not planned | A plan approved as its own piece of work. | None |
| OI-06 | Developer tooling differs from Fedora Handbook v1.3.0: the Impeccable design hooks are registered twice in the global Claude Code settings, and the `wayfinder` and `improve-codebase-architecture` skills are switched off. | 0027 | Operator | Open | Hooks match the handbook baseline, or the difference is accepted; a decision on the two skills. | Specification (design work) |
| OI-58 | Review the Architecture Discovery Closeout, approve the commit of the discovery record, and formally close the discovery phase. | 0034 | Product Owner | **Closed 2026-12-08.** The Product Owner approved the commit on condition that a final independent review passed. It found no critical finding and no contradiction affecting the architecture baseline, and the record was committed to the local branch `docs/architecture-discovery`. | Commit `f331450671ed525d0f3958de16881a07299869de`; the final independent review result of 2026-12-08. | None (closed) |

## Legal and privacy

| ID | Item | ADR | Owner | Status | Required evidence | Blocking gate |
|---|---|---|---|---|---|---|
| OI-07 | Name the Data Controller, any Joint Controller, each Data Processor and the person responsible for PDPA. | 0010 | District Health Office | Open; now urgent: OI-02 needs the person responsible for PDPA; still needed for the RoPA; legal opinion not sought (ADR-0035) | Written statement from the organisation. | Production Readiness Sign-off |
| OI-08 | Confirm the legal basis: public task for general personal data and an applicable section 26 exception for health data; confirm that consent is not a condition of registration. | 0010 | Legal/PDPA officer | Closed 2026-12-09 by Product Owner risk acceptance, without a legal opinion (ADR-0035) | Written confirmation; ADR-0010 moved to accepted. | Final Architecture Sign-off |
| OI-09 | Decide whether hosting on Cloudflare is a cross-border transfer and on what footing it is allowed; review Cloudflare's data processing terms. | 0010, 0012 | Legal/PDPA officer | Closed 2026-12-09 by Product Owner risk acceptance, without a legal opinion (ADR-0035) | Written decision referring to `docs/research/cloudflare-hosting-for-thai-health-data.md`; Cloudflare confirmed as production platform or the fallback invoked. | Final Architecture Sign-off |
| OI-10 | Include in the legal review: staff data processed by Cloudflare Access; the limit that Worker secrets are not customer-controlled key management; and the fact that the legacy system already passes patient data through Cloudflare Pages and Google Apps Script. | 0018, 0020, 0022 | Legal/PDPA officer | Closed 2026-12-09 by Product Owner risk acceptance, without a legal opinion (ADR-0035) | The three points addressed in the written decision of OI-09. | Final Architecture Sign-off |
| OI-11 | Produce the record of processing activities (RoPA) and the privacy risk assessment (DPIA), including whether field-level encryption should extend beyond Person Identifiers. | 0010, 0022 | Legal/PDPA officer, Product Owner | Open | RoPA and DPIA documents; threat model for the encryption scope. | Production Readiness Sign-off |
| OI-12 | Set retention periods, triggers and disposition methods per data category, including audit log, backups and import history. (Handoff Export files are covered by OI-15.) | 0011, 0029, 0030, 0033 | Legal/PDPA officer | Open; structure decided. One number set: Pending Sign-ins, seven days, decided by the Product Owner under ADR-0035 (ADR-0037) | Approved Data Retention Policies, versioned. | Production Readiness Sign-off |
| OI-13 | Write the Privacy Notice and the procedure for giving it, including when the person cannot be told. | 0010 | Legal/PDPA officer | Open | Approved, versioned notice and procedure. | Production Readiness Sign-off |
| OI-14 | Define the Data Subject Request procedure. | 0010 | Legal/PDPA officer, District Health Office | Open | Approved procedure with who receives, decides and records. | Production Readiness Sign-off |
| OI-15 | Set the rules for Emergency Access and Handoff Export: necessity, legal basis, recipients and data scope per event; and the storage, access, lifetime and disposal of export files. | 0009, 0010, 0030 | Legal/PDPA officer, Product Owner | Open | Approved rules. | Production Readiness Sign-off |
| OI-16 | Approve public reporting: its purpose, the list of metrics, suppression thresholds, area level, frequency and snapshot lifetime. | 0021 | Legal/PDPA officer, Product Owner | Open | Approved Publication Policy and metric declarations. | Dashboard Publication |
| OI-17 | Approve or refuse External Navigation that sends a Dwelling's location to an outside service. | 0031 | Legal/PDPA officer | Open; disabled by default | Written decision. | Feature approval (External Navigation) |
| OI-18 | Purpose and Legal Basis Review for the Flood module and for the PM2.5 module, including the import of chronic-disease lists. | 0010, 0015, 0024 | Legal/PDPA officer | Open | A passed review per module, tied to a Processing Declaration version. | Module Activation (Flood; PM2.5) |

## Facts and permissions only the office can supply

| ID | Item | ADR | Owner | Status | Required evidence | Blocking gate |
|---|---|---|---|---|---|---|
| OI-19 | Count the users who need accounts against the 50 Cloudflare Access seats, including seats used by other systems in the same Zero Trust organisation. | 0020 | Operator | Open | The count and the seat usage; a decision if they do not fit. | Final Architecture Sign-off |
| OI-20 | Confirm GISTDA's terms of use for Care Map and the right to call its endpoints. Use in the PA Dashboard is not approval. This comes before the live connectivity spike (OI-34) and blocks connecting to the real data source; it does not block development of the module's domain against a mock data provider. | 0025 | District Health Office | Open | Written terms or permission from GISTDA, stating whether a trial connection is allowed. | Feature approval (connecting to GISTDA) |
| OI-21 | Establish which air-quality source and which thresholds Phrae provincial health office uses, and what it requires a district to report. | 0025 | District Health Office | Open; not found in national sources | The province's guidance or order. | Final Architecture Sign-off |
| OI-22 | Identify the source systems for ADL scores and for chronic-disease data, and the form in which they arrive. | 0005, 0024, 0033 | District Health Office | Open; not stated anywhere in the legacy repository | Named source, sample layout (synthetic) and who supplies it. | Specification (imports) |
| OI-23 | Supply the master data for Service Units and Service Areas. | 0007, 0032 | District Health Office | Open | The list of units and the villages each normally covers. | Specification (registry) |

## Health criteria

| ID | Item | ADR | Owner | Status | Required evidence | Blocking gate |
|---|---|---|---|---|---|---|
| OI-24 | Approve the ADL Assessment Criteria and the population they apply to. | 0005 | Health officer | Open | Signed-off, versioned criteria. | Final Architecture Sign-off |
| OI-25 | Approve the Flood criteria: exposure levels, Enrollment Criteria, Evacuation Priority criteria and Emergency Enrollment rules. | 0023 | Health officer | Open. Until then the Evacuation Priority is built under made-up provisional criteria (Product Owner, 2026-12-19, 9GotStory/care-map#31): high for a Person relying on a medical device or bed-bound, mid for one home-bound or with No Caregiver, low otherwise, and not calculable where the device dependency is not recorded, the ADL is not assessed or the caregiver is not recorded, unless what is known already makes it high (Product Owner, 2026-12-20); ordered high, not calculable, mid, low. Each Person keeps the order number of the reader's whole list under any filter or sort, and an override needs criteria in force to give a level (Product Owner, 2026-12-20). They read no flood situation until a Dwelling can be assessed (#39), are marked synthetic and are in force only where `SYNTHETIC_CRITERIA=on`, which production refuses, so the list says its order is provisional. With none in force every priority is not calculable and the list keeps to village and house number, with no order numbers (Product Owner, 2026-12-15 and 2026-12-19). | Signed-off, versioned criteria. | Final Architecture Sign-off |
| OI-26 | Approve the PM2.5 criteria: the medical vulnerabilities that enrol, what the module's Hazard Risk Assessment is, Warning-sign Screening, numeric thresholds and episode rules, taking into account what the province uses (OI-21). Follow-up frequency is no longer a criterion: follow-up is at staff judgement, and the health officer may supply guidance text that the system shows but never computes or enforces (Product Owner, 2026-12-08). Until then the module is built under made-up episode rules (Product Owner, 2026-12-16, 9GotStory/care-map#43) and made-up Enrollment Criteria (relying now on an oxygen concentrator, an oxygen cylinder or a home ventilator; Product Owner, 2026-12-16, 9GotStory/care-map#44), both marked synthetic and in force only where `SYNTHETIC_CRITERIA=on`, which production refuses. | 0024, 0025 | Health officer | Open | Signed-off, versioned criteria. | Final Architecture Sign-off |
| OI-27 | Decide which Vulnerability Groups the registry holds at the start, beyond Bed-bound and Home-bound. | 0002, 0005, 0024 | Health officer, Product Owner | Open | The approved list. | Specification (registry) |

## Technical spikes

Architecture-critical spikes block Final Architecture Sign-off; each closes with a written finding and, where it changes a decision, an updated ADR approved by the Product Owner.

| ID | Item | ADR | Owner | Status | Required evidence | Blocking gate |
|---|---|---|---|---|---|---|
| OI-28 | Verify the template baseline with `pnpm verify` before adoption, and verify again after adoption and before any domain implementation. | 0017 | Developer | Closed 2026-12-09: before adoption `pnpm verify` passed on the template at `38f6549`; after adoption it failed only on Prettier over 22 Care Map documents, resolved by excluding prose documents from Prettier; after the sample feature was removed and the harness added it passes (9GotStory/care-map#5) | The baseline result recorded before adoption; the post-adoption result recorded before domain work begins. | Template Adoption |
| OI-29 | Examine the template's `api.ts` lint exemption before it enters the exception registry. | 0016 | Developer | Closed 2026-12-09: the exemption is removed; DEP-008 allows type-only imports instead (Product Owner, ticket #5) | A decision: remove, replace or register with owner, reason and review date. | Template Adoption |
| OI-55 | At adoption: adapt the template ADRs that still apply into Care Map ADRs with a reference to their origin, and record the adoption date and the list of files changed from the snapshot. | 0017 | Developer | Open; template ADR-0003 adapted as ADR-0042 (`9GotStory/care-map#95`); template ADRs 0001 and 0002 remain to be adapted | New ADRs for the adapted decisions; ADR-0017 completed. | Template Adoption |
| OI-30 | Choose a dependency-analysis tool that supports the current TypeScript and ESLint versions. | 0016 | Developer | Open | Spike note; the tool catching a deliberate violation. | Final Architecture Sign-off |
| OI-31 | Establish how accurately SQL table ownership can be checked, and write down the limits of static analysis. | 0014, 0016 | Developer | Open | Spike note with the limits stated. | Final Architecture Sign-off |
| OI-32 | Confirm that the chosen migration layout is supported by Wrangler and by the template's offline verification, with identical ordering. | 0014 | Developer | Open | Spike note; the same order shown in both. | Final Architecture Sign-off |
| OI-33 | Evaluate database-level enforcement of an append-only audit log on D1 and a tamper-evident mechanism; state the limits for anyone with direct database access. | 0029 | Developer | Open | Spike note. | Final Architecture Sign-off |
| OI-34 | Confirm that a Cloudflare Worker can reach GISTDA, starting from the endpoints in its open-data list. | 0025 | Developer | Open; proven only from Google Apps Script. Decided 2026-12-08: the terms of use and the right to call the endpoints are checked first (OI-20). If they allow a trial connection, the spike makes a limited number of requests and sends no personal data. A successful test is not approval of the production integration. Until then a mock data provider is used. | The outcome of OI-20; then a spike note with the endpoints, response shape, failure behaviour and the number of requests made. | Final Architecture Sign-off |
| OI-35 | Compare direct tile access, a Worker tile proxy and a self-hosted regional basemap; choose a map provider. | 0031 | Developer, Product Owner | Open | Spike note weighing privacy, licensing, attribution, performance, availability, storage and quota; entry in the External Service Registry. | Final Architecture Sign-off |
| OI-36 | Find a synthetic identifier namespace, or a confirmed set of test identifiers, that cannot match a real person. | 0022 | Developer | Open | The scheme and the evidence that it is safe. | Final Architecture Sign-off |
| OI-37 | Decide the traceability policy: what is recorded for list, map, search, detail and export, and what can therefore be claimed about tracing access to an individual. | 0029 | Product Owner, Developer | Open | The written policy. | Final Architecture Sign-off |
| OI-53 | How a confirmed death reaches modules, and how a Lifecycle Command is delivered. | 0008, 0013, 0015 | Product Owner, Developer | **Closed at the level of the architecture decision, 2026-12-08.** Decided: the confirmation is a Domain Event owned by the registry; the platform's Lifecycle Coordinator then sends a Lifecycle Command by the outbox to every module concerned. Implementation and automated verification remain, under OI-39. | ADR-0008, ADR-0013 and ADR-0015, the glossary and rules BEH-066 and BEH-067 updated. | None (closed) |
| OI-38 | Work out how a Release is promoted from staging to production on Workers so that what was verified is what is deployed. | 0028 | Developer | Open; assigned to implementation | The pipeline demonstrated on staging. | Production Readiness Sign-off |

## Readiness for production

| ID | Item | ADR | Owner | Status | Required evidence | Blocking gate |
|---|---|---|---|---|---|---|
| OI-39 | Implement the rules of the Architecture Rule Catalog, each with a positive and a negative test, inside `pnpm verify`. | 0016 | Developer | Open; all 101 rules are Planned | Each mandatory rule marked Enforced, with its tests. | Production Readiness Sign-off |
| OI-40 | Write the module development guide and the minimal example module, and prove a module can be added without changing the registry. | 0015, 0016 | Developer | Open. The test-only example module (`src/worker/test/example-module.ts`) is registered, activated and suspended through the test composition root with no registry change (#10), and publishes to and receives Domain Events from other test Modules (#11); disposition follows #25; the guide is not written. | The guide, the example and the passing test. | Production Readiness Sign-off |
| OI-41 | Capacity testing with Synthetic Data simulating heavy use during a hazard event, including audit write volume against the free-tier quotas; set warning and critical thresholds. | 0029, 0030 | Developer, Operator | Open | Test report and the thresholds. | Production Readiness Sign-off |
| OI-42 | Backup and recovery runbook, including backup frequency, with a restore tested using Synthetic Data and the check against the Disposition Record. | 0011, 0030 | Operator, Developer | Open | Runbook and the record of a tested restore. | Production Readiness Sign-off |
| OI-43 | Key management procedures: recovery, backup, rotation, revocation and response to compromise. | 0022 | Operator | Open | Procedures and a tested rotation. | Production Readiness Sign-off |
| OI-44 | Incident response runbook; RPO and RTO endorsed by the office. | 0030 | Operator, District Health Office | Open | Runbook and the endorsed figures. | Production Readiness Sign-off |
| OI-45 | Account procedures: onboarding, offboarding, identity recovery, session policy, MFA for every user, and a security review before any use of email one-time PIN. | 0020 | Operator | Open | Procedures and the Access configuration checked. | Production Readiness Sign-off |
| OI-46 | Review the observability configuration and automatic request logging before production. | 0029 | Developer, Operator | Open | Configuration reviewed; logs shown to hold no personal data. | Production Readiness Sign-off |
| OI-47 | Migration tool rehearsed with Synthetic Data, and a detailed migration and cutover plan written. | 0026 | Developer, Operator | Open; planned for when the new system is ready | Rehearsal record with every source row accounted for; the plan. | Production Readiness Sign-off |
| OI-48 | Security, privacy, UAT, accessibility (WCAG 2.2 AA) and design verification, including what automated checks cannot judge. | 0027, 0034 | Product Owner | Open | Verification records. | Production Readiness Sign-off |
| OI-54 | Set the review rounds for Emergency Access, Identifier Reveal, export and suspicious access patterns. | 0029 | Product Owner, Operator | Open | The schedule and who carries out each review. | Production Readiness Sign-off |
| OI-56 | For each module: security review and migration verification before it is Activated. | 0015 | Developer, Operator | Open | A passed security review and migration verification per module. | Module Activation (Flood; PM2.5) |
| OI-57 | Create the central exception registry and fix its location. | 0016 | Developer | Closed 2026-12-09: `docs/architecture/exception-registry.json`, referenced from the Architecture Rule Catalog; empty | The registry in the repository, referenced from the Architecture Rule Catalog. | Production Readiness Sign-off |

## Product and design discovery

Decisions deliberately left to the next phase. They do not block it; they are its work.

| ID | Item | ADR | Owner | Status | Required evidence | Blocking gate |
|---|---|---|---|---|---|---|
| OI-49 | Decide V1 scope against the Legacy Feature Parity Checklist. | 0017 | Product Owner | Closed 2026-12-09: a decision per row is recorded in `docs/legacy/feature-parity-checklist.md`. The public dashboard is not in V1; routine import depends on OI-51. | A decision per row of `docs/legacy/feature-parity-checklist.md`. | Specification (V1) |
| OI-50 | Write `PRODUCT.md`, then information architecture, user journeys and critical workflows, then `DESIGN.md`; obtain the Product Owner's visual sign-off. | 0027 | Product Owner | Closed 2026-12-09: `PRODUCT.md`, `docs/design/information-architecture.md`, four workflow briefs in `docs/design/briefs/`, `DESIGN.md` and the Flood specimen in `docs/design/specimen/`; the Product Owner gave the visual sign-off on 2026-12-09. | The documents and the recorded sign-off. | Specification (screens) |
| OI-51 | Decide the actual Import Profiles, file formats and columns. | 0033 | Product Owner, District Health Office | Open; depends on OI-22 | The declared profiles. | Specification (imports) |
| OI-52 | Decide roles and permission sets for the three kinds of user (Service Unit Staff, District Health Office Staff, System Administrator), who holds the Audit Viewer permission, and what a Supporting Care Unit may see. | 0007, 0009, 0029 | Product Owner | Open. Decided 2026-12-08: declaring, adjusting and closing a `Flood Event`, and confirming, dismissing and closing a `PM2.5 Episode`, need the `Event Coordinator` permission, granted only to District Health Office Staff. Decided 2026-12-09: District Health Office Staff see every Person in the district and every module's data, still granted explicitly to each account; the role holds Identifier Reveal and Identifier Search by default, and each reveal still needs a reason and an audit entry (ADR-0022). Decided 2026-12-09: `Person Merge`, undoing one, and `Registered in Error` need the `Registry Steward` permission, granted to named District Health Office Staff; other queue work is open to all District Health Office Staff. Until a holder of module activation approval is named, the `module_activation_approver` permission set exists but account management cannot grant it; only fixtures give it (#10). Decided 2026-12-10 (ADR-0041): the office's one System Administrator holds it, and account management grants it like any other permission set; activation keeps one approver (#73). Until a holder of the delivery review is named, the `delivery_reviewer` permission set exists but account management cannot grant it; only fixtures give it (#11). Provisional until this closes (Product Owner, 2026-12-16, 9GotStory/care-map#44): starting and ending `Individual Monitoring` is open to Service Unit Staff for their own unit's people and to District Health Office Staff for anyone. Provisional until this closes (Product Owner, 2026-12-19, 9GotStory/care-map#31): `Priority Override`, and withdrawing one, is its own permission, held by District Health Office Staff for anyone in the district. | The permission model. | Specification (access) |
