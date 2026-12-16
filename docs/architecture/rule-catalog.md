# Architecture Rule Catalog

The central list of architecture fitness functions (ADR-0016). Each rule has a stable Rule ID, a description and the ADR it protects, and must have an automated test with both a positive case (valid code passes) and a negative case (a deliberate violation is caught).

**Status of this catalog:** foundation built (9GotStory/care-map#5, 2026-12-09). DEP-003, DEP-004, DEP-005 (9GotStory/care-map#24), DEP-008, DEC-011, DEC-023 and DEC-025 are `Enforced`: each runs in `pnpm verify` through the harness in `scripts/architecture/`, which on every run also proves each rule both ways against its own valid and violation examples and fails closed if a checker, the file list or the registry cannot be read. A Dependency or Declaration rule becomes `Enforced` only when it is registered in `scripts/architecture/rules/index.ts` with positive and negative tests. _Proposed, awaiting the Product Owner's agreement:_ a Behaviour rule counts as `Enforced` when its integration tests, allowed and refused, run in `pnpm verify`. On that basis BEH-024 to BEH-028 (9GotStory/care-map#6; BEH-025's clause that an email alone never links is tested through binding by sign-in reference, #8), BEH-006, BEH-047 and BEH-049 (#7), BEH-071 (ADR-0039), and BEH-011, BEH-012 and BEH-048 (#11), are marked `Enforced`. BEH-013 stays `Planned`: a handler's effect and its idempotency record are one batch, and a duplicate delivery does no harm (#11), but tolerance of out-of-order events is each handler's own and waits for the first real handler's tests. BEH-070 (ADR-0038) was `Enforced` and is now `Superseded` by ADR-0041; its tests go when the Grant Request is removed. BEH-050 stays `Planned`: it holds only by the entry's shape (no field takes a changed value; the Audit Viewer's filters are a closed list) and has no test of its own. BEH-008, BEH-009 and BEH-021 stay `Planned`: every route of a Module that is not Activated is refused, and an unknown status denies (#10), and Domain Event delivery to such a Module is held, unattempted, until it is Activated (#11), and a scheduled job runs only while its Module is Activated (#41), but Lifecycle Command delivery is not yet gated; a Suspended module's user routes are refused (#10), its lifecycle handlers wait for #21; the example module is registered, activated, suspended and receives events with no registry change (#10, #11), disposition waits for #25. BEH-002 and BEH-003 are marked `Enforced` (9GotStory/care-map#12): the central authorization service decides registration, the people list and the person page, with the Organization Scope inside each query; another unit's Persons appear in no list and are refused by handle, and grants are read only from the Module a request is for. BEH-018 is marked `Enforced` (9GotStory/care-map#113): every Public Contract call given a merged-away Person ID or Dwelling ID answers for the one that stands and says so, only within the caller's scope; two Persons alike in every fact stay two; and the database refuses an alias that leads to another alias, is recorded twice or is edited. The merges themselves (#61, #63) bring their own tests. BEH-001 stays `Planned` until search, map, dashboard and export exist to be refused too. BEH-062 stays `Planned`: the registry's Public Contract refuses, and records, a call to any of its queries (Person summary, Persons by area, Dwelling and location, Dwelling position (#28), Primary Responsible Unit, memberships, latest Vital Status and Registration Status, Person exists and is in an allowed state, Canonical Person IDs and the Dwellings that stand (#113), Medical Device Dependency and its entries (#44), open Data Quality Review items (#55), subdistrict names, subdistricts with their villages, and Service Unit names (#29)) that carries no context the central authorization service issued for that request, one decided on permissions other than the calling Module's declared ones, or one that does not cover the fields the call reads, and records the refusal under the calling Module; a context is frozen, so a Module cannot widen it (#24); a Module reporting its open events reads through the same contract, on a context the service decides for that reader (#28). Its first commands, raising Data Quality Review items (#55) and pairs of possible duplicates (#60), are refused the same way; the others are not yet built (#114). BEH-039 stays `Planned`: a Flood Event's list marks every Dwelling Not Assessed, keeps its Flood-Eligible residents and counts it, and shows nothing as Low Risk (#28), but the Assessment Queue and the first assessment wait for #39. BEH-041 stays `Planned`: after a Flood Event is declared, another unit's account and the people it reaches are as they were (#27), but Emergency Access itself is not yet built (#35). BEH-004 stays `Planned`: a System Administrator is refused every Person path (#12), but no test yet grants one a role and finds the grant in the Audit Log. BEH-005 stays `Planned`: a role moved to another unit loses its old unit's Persons on the next request (#12), but revoking a Permission is not yet tested. BEH-051 stays `Planned`: addresses and requests carry session-bound handles, never a Person ID (#12), but the platform's request and exception logging has no test yet. BEH-045 is marked `Enforced` (9GotStory/care-map#41): the server derives Current, Stale and Unavailable, a missing value is never stored or sent as zero, and the PM2.5 watch view states each reading's source, nature, averaging period and freshness; each later place that shows a reading (#42) brings its own tests. BEH-046 is marked `Enforced`: a proposal is told to Event Coordinators alone, changes no account and writes one Domain Event, only an Event Coordinator's confirmation makes the episode stand (9GotStory/care-map#43), and neither enrols anyone under Individual Monitoring (#44). BEH-043 stays `Planned`: a Person is enrolled only by citing a registry fact the approved Enrollment Criteria accept, and age, pregnancy or being bed-bound alone is refused (#44), but Protection Actions, which create no Person record, are not yet built (#49). BEH-063 stays `Planned`: an episode's Domain Events carry its status and subdistrict codes and never the dismissal reason (#43), but no check yet covers every event type (#81). DEC-001, DEC-002 and DEC-003 stay `Planned`: the composition root refuses to start on a duplicate Module ID, table prefix or permission namespace, a table outside its prefix or a dependency on an unregistered module (#10), but none is yet a harness rule. Every other rule is `Planned`. Rules are added as each ADR is implemented. Rule IDs are never reused.

Not every ADR has a rule. A decision about process is verified by a checklist or approval evidence instead, tracked in the Open Items Register: ADR-0017 (template adoption: OI-03, OI-28, OI-49, OI-55), ADR-0018 (privacy investigation: OI-01, OI-02; its artifact protection gate is rule DEC-023), ADR-0019 (legacy risk register: OI-05), ADR-0026 (migration rehearsal: OI-47; legacy retirement as separate work: OI-59) and ADR-0034 (sign-off: OI-58).

Exceptions are not recorded here. They live in the central exception registry, `docs/architecture/exception-registry.json` (OI-57), each with rule ID, scope (one repository path), owner, reason, ADR reference and review date. The gate fails on an exception that has expired, no longer matches a violation, names an unknown rule or leaves a field empty. The registry is empty.

## Dependency rules

What may import what.

| Rule ID | Rule | ADR | Status |
|---|---|---|---|
| DEP-001 | Domain and application layers do not import the Cloudflare SDK, `D1Database`, R2, KV, the Worker context or any runtime-specific API. | 0012 | Planned |
| DEP-002 | The `D1Database` binding appears only in infrastructure and the composition root. | 0014 | Planned |
| DEP-003 | A module is used from outside only through its Public Contract; no import of another module's internal services or repositories. | 0013 | Enforced |
| DEP-004 | The Core Module does not depend on any Feature Module. | 0013 | Enforced |
| DEP-005 | Feature Modules do not depend on each other. | 0013 | Enforced |
| DEP-006 | No circular dependency between modules or between layers. | 0013, 0015 | Planned |
| DEP-007 | Modules are registered only by static import in the composition root; no dynamic plugin loading or runtime module discovery. | 0015 | Planned |
| DEP-008 | Client code does not import Worker runtime code. A type-only import is allowed, since TypeScript erases it; this replaces the template's `api.ts` exemption (OI-29). | 0016 | Enforced |

## Declaration rules

What manifests, SQL and migrations may state.

| Rule ID | Rule | ADR | Status |
|---|---|---|---|
| DEC-001 | Every module has a typed Module Manifest that is complete for the data it holds and the duties it carries. | 0015 | Planned |
| DEC-002 | Module IDs, table prefixes, routes and permission namespaces are unique across modules. | 0015 | Planned |
| DEC-003 | Every table has exactly one declared owner, and its prefix matches that owner. | 0014 | Planned |
| DEC-004 | SQL in a module refers only to that module's tables: no cross-module read, write, JOIN or view. | 0014 | Planned |
| DEC-005 | Every migration has one owning module and touches only that owner's tables. | 0014 | Planned |
| DEC-006 | No foreign key and no cascade crosses a module boundary. | 0014 | Planned |
| DEC-007 | There is one global migration sequence, and an applied migration is never edited, moved or renamed. | 0014 | Planned |
| DEC-008 | Every module that holds data about a Person declares lifecycle handlers for a confirmed death and for Data Disposition. | 0008, 0011, 0015 | Planned |
| DEC-009 | Every module, including the registry, has a Processing Declaration: purpose, legal basis, required data, authorised recipients and retention policy. | 0010, 0011 | Planned |
| DEC-010 | Every event definition carries event ID, event type, schema version, aggregate ID, aggregate version and occurred-at. | 0013 | Planned |
| DEC-011 | No inline suppression of an architecture rule exists; every exception is in the central registry, and none is expired or stale. | 0016 | Enforced (inline ESLint directives that switch off `no-restricted-imports` or every rule; generated `worker-configuration.d.ts` excluded) |
| DEC-012 | No client code stores an authentication token in localStorage or places one in a URL query string. | 0020 | Planned |
| DEC-013 | Public routes are exactly the explicit allow-list; adding one without changing the list fails verification. | 0021 | Planned |
| DEC-014 | Every published metric is statically declared with a metric ID, definition, version and Publication Policy; none is built from a dynamic query, arbitrary grouping or database column name. | 0021 | Planned |
| DEC-015 | Every GitHub Action is pinned by full commit SHA, and every workflow declares least-privilege permissions. | 0028 | Planned |
| DEC-016 | No workflow deploys to production from a push or a tag, and no workflow refers to a production credential while the repository is on GitHub Free. | 0028 | Planned |
| DEC-017 | The staging deployment and its remote migration depend, in the same workflow run, on the verification gate and the secret scan passing for the commit being deployed. | 0016, 0028 | Planned |
| DEC-018 | Production configuration remains a placeholder that the deployment preflight rejects until production is approved. | 0012, 0028 | Planned |
| DEC-019 | Every outside domain named in the Content Security Policy, in client code or in a server-side integration appears in the External Service Registry with an approved status; no third-party analytics, tracking script or external CDN is referenced. | 0031 | Planned |
| DEC-020 | No module contains a hard-coded province or district code, organisation code, boundary, map centre or district name; these come only from the deployment configuration or registry master data. | 0032 | Planned |
| DEC-021 | No table carries a tenant identifier, and no Permission distinguishes one district from another: Organization Scope stays within the deployment's single district. | 0032 | Planned |
| DEC-022 | Every Data Import runs through a statically declared Import Profile with profile ID, version, domain owner, source, allowed fields, permission and Processing Purpose; no arbitrary column mapping or generic table import exists. | 0033 | Planned |
| DEC-023 | The artifact protection gate, in CI and in local verification, rejects Playwright artifacts, database dumps, production data, logs, secrets and unauthorised data files, while allowing design assets and approved synthetic test fixtures. | 0018 | Enforced (path-based; secrets in content are left to Gitleaks, which runs in CI) |
| DEC-024 | Module UI code uses the shared design tokens and components and contains no hard-coded colour or typography value. | 0027 | Planned |
| DEC-025 | No deployable Worker configuration enables the test authentication adapter: no wrangler configuration file (`wrangler.jsonc`, `wrangler.json`, `wrangler.toml`) sets `AUTH_MODE` to `test`, a default `TEST_IDENTITY`, or `APP_ENV` to `local`; local runs set them in the untracked `.dev.vars`. Text-based; variables set in a dashboard are outside its reach. | 0020 | Enforced |

## Behaviour rules

Integration tests of what the system must and must not do.

| Rule ID | Rule | ADR | Status |
|---|---|---|---|
| BEH-001 | A request with no Permission that allows it is refused on every path: list, detail, search, map, dashboard and export. | 0009 | Planned |
| BEH-002 | Staff of one Service Unit cannot reach a Person of another unit without a Permission that covers it. | 0007, 0009 | Enforced |
| BEH-003 | Access to the registry does not give access to a module's data; Module Scope is checked separately. | 0009 | Enforced |
| BEH-004 | A System Administrator cannot reach health data by default; it comes only from a role or permission granted to the account, and every such grant is recorded in the Audit Log. | 0009, 0041 | Planned |
| BEH-005 | A revoked Permission takes effect on the next request, before any session expires. | 0009 | Planned |
| BEH-006 | The audit log is written on the server for granted and denied access. (What it may hold is rule BEH-050.) | 0009, 0029 | Enforced |
| BEH-007 | Emergency Access is limited by event, area, data, actions and duration, and does not allow exporting or editing everything. | 0009 | Planned |
| BEH-008 | A module that is not Activated cannot be reached on any path, and an undeterminable activation status denies access. | 0015 | Planned |
| BEH-009 | A Suspended module stops normal operations and scheduled jobs but still meets its Lifecycle Obligations, with task-specific access only. | 0015 | Planned |
| BEH-010 | A module cannot be Retired until its disposition is verified and no events or Retention Holds are pending. | 0015 | Planned |
| BEH-011 | An event is recorded if and only if its data change committed; none is produced when a conditional update matches no row. | 0013 | Enforced |
| BEH-012 | Events are delivered at least once with bounded retry and backoff; a handler failure does not roll back the registry change; delivery status is kept per event and subscriber. | 0013 | Enforced |
| BEH-013 | Handlers are idempotent under duplicate and out-of-order events, and a handler's effect and its idempotency record are written atomically. | 0013 | Planned |
| BEH-014 | For death, revoked permissions and data disposition, the latest state is checked with the Core Module before the action is allowed. | 0013 | Planned |
| BEH-015 | A confirmed death ends the Person's memberships, Residence, Care Responsibility and every active Module Enrollment, with history kept. | 0008 | Planned |
| BEH-016 | Person-level Data Disposition is idempotent and retryable, blocks new references once started, and completes only when every affected module has confirmed and verification has passed. | 0011, 0014 | Planned |
| BEH-017 | Data that has been through Data Disposition is never brought back from a backup. | 0011, 0030 | Planned |
| BEH-018 | Persons and Dwellings are never merged automatically, and a merged-away Person ID still resolves to the Canonical Person ID. | 0004, 0006 | Enforced |
| BEH-019 | Absence from an import file changes no Registration Status, Vital Status or Vulnerability Membership. | 0008 | Planned |
| BEH-020 | A missing assessment is never shown or counted as a result: Not Assessed and Assessment Unknown are distinct from Low Risk and from any Dependency Level. | 0002, 0005 | Planned |
| BEH-021 | A new module can be registered, activated, suspended, receive events and carry out disposition without any change to the registry's internal code or schema, and without changing existing modules' behaviour. | 0001, 0015, 0016 | Planned |
| BEH-022 | Migrations succeed on a fresh database and as an upgrade from the previous version. | 0014 | Planned |
| BEH-023 | Domain and application tests run without the Cloudflare runtime. | 0012 | Planned |
| BEH-024 | A protected request is refused, failing closed, when its token is missing, invalid, expired or issued for the wrong audience. | 0020 | Enforced |
| BEH-025 | A Verified Identity with no approved User Account, or with one whose User Account Status is suspended, is refused; a matching email alone never links an identity to an account. | 0020 | Enforced |
| BEH-026 | The application cannot be reached by any route that sidesteps the access policy, such as a `workers.dev` or preview URL. | 0020 | Enforced |
| BEH-027 | The test authentication adapter cannot be enabled in any remote environment. | 0020 | Enforced |
| BEH-028 | State-changing operations are refused without CSRF protection. | 0020 | Enforced |
| BEH-029 | A public route can return only a published snapshot; it cannot reach individual records, health-data tables or the registry's Public Contract. | 0021 | Planned |
| BEH-030 | A value below the approved threshold, or derivable from totals or other published values, is published as Suppressed, never as a number and never as zero. | 0021 | Planned |
| BEH-031 | If privacy validation fails, no new snapshot is published. | 0021 | Planned |
| BEH-032 | The public dashboard serves nothing while it is disabled, and it is disabled by default. | 0021 | Planned |
| BEH-033 | A Person Identifier is never stored in plain text: stored values are ciphertext, tampering is detected, and a missing or wrong key fails closed with no plain-text fallback. | 0022 | Planned |
| BEH-034 | Exact-match search and duplicate prevention work through the blind index, including while a key rotation is under way. | 0022 | Planned |
| BEH-035 | List, map, dashboard and default export responses contain no Person Identifier; a detail response contains only a Masked Identifier. | 0022 | Planned |
| BEH-036 | Identifier Reveal and Identifier Search are each refused without their own Permission. A reveal requires a reason, is audited on the server and is not cached; a search is exact match only, rate limited and within the user's authorization scope. | 0022 | Planned |
| BEH-037 | No plain identifier and no blind index appears in the audit log, application logs, events or URLs. | 0013, 0022, 0029 | Planned |
| BEH-038 | Test-only identifier validation rules cannot be enabled in production. | 0022 | Planned |
| BEH-039 | A Dwelling with no Flood Exposure Assessment is in the Assessment Queue and is never shown or counted as Low Risk. | 0023 | Planned |
| BEH-040 | An Evacuation Priority cannot be entered directly; a Priority Override needs permission and a reason, is audited, and leaves the calculated value unchanged. | 0023 | Planned |
| BEH-041 | Declaring a Flood Event grants no Emergency Access by itself. | 0009, 0023 | Planned |
| BEH-042 | The Flood Module cannot change a Vulnerability Membership or the Health Profile directly; it can only ask the registry through its application service. A Relocation or Dwelling Correction prompts review and overwrites no past assessment. | 0002, 0003, 0004, 0023 | Planned |
| BEH-043 | Age or pregnancy alone never enrols a Person in the PM2.5 Module, and delivering Area-based Protection creates no Person record. | 0024 | Planned |
| BEH-044 | Counts of people under Individual Monitoring and counts of at-risk population in an area are never combined into one figure. | 0024 | Planned |
| BEH-045 | A missing or out-of-date Air Quality Reading is shown as Unavailable or Stale with its time, never as good air; every reading shown states its source, nature, averaging period and freshness. | 0025 | Enforced |
| BEH-046 | Detecting a PM2.5 Episode only alerts staff: by itself it enrols nobody, sends nothing to any Person and grants no access. An episode stands only once an authorised person confirms it. | 0025 | Enforced |
| BEH-047 | If a mandatory audit event cannot be recorded, the data is not disclosed and the action is not performed. | 0029 | Enforced |
| BEH-048 | A state-changing operation commits its domain change, audit event and outbox event together or not at all. | 0013, 0029 | Enforced |
| BEH-049 | No path edits or deletes an ordinary audit record; reading or exporting the Audit Log needs the Audit Viewer permission and is itself recorded. | 0029 | Enforced |
| BEH-050 | An audit entry holds no Person Identifier, blind index, health data or before/after value. | 0022, 0029 | Planned |
| BEH-051 | No personal data, health data, credential, token or Person ID appears in a URL, a query string or an operational log, including the platform's automatic request and exception logging. | 0029 | Planned |
| BEH-052 | The client keeps no offline copy of personal or health data: no local database, no persistent browser storage of it. | 0022, 0030, 0033 | Planned |
| BEH-053 | After a restore, data recorded in the Disposition Record does not come back into use, and service resumes only after recovery verification of data integrity, authorization, audit log, outbox and module lifecycle. | 0011, 0030 | Planned |
| BEH-054 | Reducing or suspending background jobs under quota pressure never skips a Lifecycle Obligation, a mandatory audit event or a security control. | 0029, 0030 | Planned |
| BEH-055 | In a real browser, no page makes a request to a domain outside the External Service Registry, and the Content Security Policy is served on every response, not only API routes. | 0031 | Planned |
| BEH-056 | No request to a map provider carries a Person ID, Person Identifier, name or health data, and no location is sent automatically to a routing or geocoding service. | 0031 | Planned |
| BEH-057 | External Navigation is unavailable while disabled; when enabled it requires its own Permission and the user's confirmation, records an audit event before data leaves, and sends the location only. | 0031 | Planned |
| BEH-058 | The application refuses to start or serve when its deployment configuration is missing or inconsistent, and the domain tests pass under a synthetic geographic configuration that is not Song district. | 0032 | Enforced (`GEOGRAPHIC_SCOPE_PROVINCE` and `GEOGRAPHIC_SCOPE_DISTRICT` required and consistent; the Worker suite runs under the synthetic scope 99 / 9901; master data outside the scope is refused) |
| BEH-059 | An import and manual entry of the same data produce the same validation, authorization, audit and domain-rule outcomes; the server re-validates everything and never trusts the browser's result. | 0033 | Planned |
| BEH-060 | In an import, a blank cell clears nothing, absence from the file changes no status or enrollment, no Person is merged, older data never overwrites newer data, and repeating a batch changes nothing. | 0006, 0008, 0033 | Planned |
| BEH-061 | If an architecture checker malfunctions, cannot run or cannot read its configuration, the verification gate fails. | 0016 | Planned |
| BEH-062 | Every query and command through a Public Contract carries the caller's authorization context, and is refused without it. | 0009, 0013 | Planned |
| BEH-063 | An event payload carries only what is necessary, and no health data or personal identifier beyond that. | 0013 | Planned |
| BEH-064 | A module creating or changing data that refers to another module's record first checks, through the Public Contract, that the record exists and is in an allowed state, and a concurrent Person Merge or Data Disposition cannot slip between that check and the write. | 0014 | Planned |
| BEH-065 | Encrypted Person Identifiers remain readable after a tested key recovery. | 0022 | Planned |
| BEH-066 | Confirming a death records a Domain Event, and the Lifecycle Coordinator sends a Lifecycle Command to every module concerned, including a Suspended module and any module with a Lifecycle Obligation outstanding; delivery is tracked until each has ended its active enrollment and confirmed. | 0008, 0013, 0015 | Planned |
| BEH-067 | Acting on a death, or correcting a mistaken record of death, deletes no enrollment or operational history, and a correction never reopens an earlier enrollment automatically. | 0008 | Planned |
| BEH-068 | Every screen passes the automated WCAG 2.2 AA checks in a real browser, at desktop and mobile widths. | 0027 | Planned |
| BEH-069 | No risk, priority, operational status or data-quality status is conveyed by colour alone; each has a text or icon signal. | 0027 | Planned |
| BEH-070 | Giving or restoring a guarded grant (the System Administrator role or the Audit Viewer permission set), by a change of access, by reactivation or by linking a sign-in, takes effect only once a second System Administrator approves the Grant Request. The one who asked never approves; a decision is final; a request whose account or requester has changed since it was made cannot be approved. | 0038 | Superseded (0041) |
| BEH-071 | The Synthetic Data label is shown unless a production Deployment sets `SYNTHETIC_DATA_LABEL=off` and declares the Real-Data Gate by naming the record of each approval it requires. `off` anywhere else, or with the declaration missing, incomplete or contradictory, is refused as a configuration problem; any other value shows the label. | 0039 | Enforced |
| BEH-072 | A Module whose declared Processing Declaration version differs from the one its Activated status was approved on is refused on every user path and absent from the shell until an authorised person approves the new version; its Lifecycle Obligations continue. Becoming Activated names one reference for each of the Purpose and Legal Basis Review, the security review and the migration verification. | 0015, 0040 | Planned |
| BEH-073 | A change of access, reactivation or linking of a sign-in takes effect at once, the System Administrator role and the Audit Viewer and module activation approver permission sets included, and a System Administrator may make it to their own account; each is recorded in the Audit Log. A change that would leave no approved System Administrator is refused. | 0041 | Planned |
