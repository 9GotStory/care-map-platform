# Open Items Register

What is unresolved and still matters after the rebuild (ADR-0048, ADR-0049). Each item has an owner, a status, the evidence that closes it and the gate it blocks (ADR-0034). All items are **Open** unless the status says otherwise. An ID is never used twice: the next is OI-85.

The register as it stood before the rebuild, with every closed item and every item about what was removed, is `docs/archive/architecture/open-items-before-rebuild.md`.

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
| Real sign-in | Before the Gmail sign-in of ADR-0050 is built, or as part of building it. |
| Specification | Before the tickets of the step concerned can be completed. |
| Legacy repository | Gates work on `9GotStory/care-map` only, not on this repository (ADR-0036). |
| Final Architecture Sign-off | Stage 2 of ADR-0034. |
| Production Readiness Sign-off | Stage 3 of ADR-0034. |
| Feature approval | Before the named feature may be switched on. |
| None | Blocks nothing, and recorded so it is not lost. |

## Repository

| ID | Item | ADR | Owner | Status | Required evidence | Blocking gate |
|---|---|---|---|---|---|---|
| OI-02 | If real data is found: notify the PDPA officer, establish the scope of access, and decide and verify remediation. | 0018 | Operator, Legal/PDPA officer | Open; active since 2026-12-09 (OI-01 found real data); needs the person responsible for PDPA (OI-07); runs in parallel, does not gate development (ADR-0036) | PDPA officer's assessment; approved remediation verified; commit SHA mapping if history is rewritten. | Legacy repository |
| OI-03 | Check the Cloudflare Pages Git integration and prevent preview deployment of new branches. | 0017 | Operator | Open; applies to the legacy repository only (ADR-0036) | Pages build settings recorded; confirmation that a non-`main` branch does not build or deploy. | Legacy repository |
| OI-04 | Decide how merge protection becomes technically enforceable (GitHub plan or other means). | 0016, 0028 | Product Owner | Open; GitHub Pro not approved in this round | Required status checks enforced on the protected branch, shown by a refused merge. | Production Readiness Sign-off |
| OI-05 | Legacy Security Risk Register (`docs/archive/legacy/security-risk-register.md`): consider the five findings proposed for a separate task (L-01 to L-05) and record any risk acceptance explicitly. | 0019 | Product Owner | Open | A decision per finding: separate remediation task approved, or risk accepted by the responsible person. | None |
| OI-59 | Stopping service on, and retiring, the legacy system. ADR-0026 makes this separate work outside the scope of building the new system. | 0026 | Product Owner, Operator | Open; not planned | A plan approved as its own piece of work. | None |
| OI-82 | ADR-0018 requires an artifact protection gate in CI and in local verification that rejects browser artifacts, database dumps and other data files. The rule that did it (DEC-023) went with the architecture harness (ADR-0049). Until this is decided, the ignore rules, Gitleaks and the PR Gate, which refuses a tracked screenshot it is shown as evidence, are what stands. | 0018, 0049 | Product Owner, Developer | Open; opened by the replacement (`9GotStory/care-map#353`) | A small check in `pnpm verify`, or ADR-0018 amended. | None |

## Legal and privacy

| ID | Item | ADR | Owner | Status | Required evidence | Blocking gate |
|---|---|---|---|---|---|---|
| OI-07 | Name the Data Controller, any Joint Controller, each Data Processor and the person responsible for PDPA. | 0010 | District Health Office | Open; now urgent: OI-02 needs the person responsible for PDPA; still needed for the RoPA; legal opinion not sought (ADR-0035) | Written statement from the organisation. | Production Readiness Sign-off |
| OI-11 | Produce the record of processing activities (RoPA) and the privacy risk assessment (DPIA), including the risk the Product Owner accepted in ADR-0049 of keeping national IDs as plain numbers. | 0010, 0049 | Legal/PDPA officer, Product Owner | Open | RoPA and DPIA documents. | Production Readiness Sign-off |
| OI-12 | Set retention periods, triggers and disposition methods per data category: a Population Record after it becomes Not in Source (30 days proposed, deleted automatically), an Added Person, the Audit Log, closed User Accounts and backups. The Population Copy also holds data of third parties, the names and telephones of the Three Doctors and of Health Volunteers, and a period must cover those. | 0030, 0044, 0048 | Legal/PDPA officer | Open | Approved Data Retention Policies, versioned. | Production Readiness Sign-off |
| OI-13 | Write the Privacy Notice and the procedure for giving it, including when the person cannot be told. | 0010 | Legal/PDPA officer | Open | Approved, versioned notice and procedure. | Production Readiness Sign-off |
| OI-14 | Define the Data Subject Request procedure. | 0010 | Legal/PDPA officer, District Health Office | Open | Approved procedure with who receives, decides and records. | Production Readiness Sign-off |
| OI-15 | Set the rules for what leaves the system: today the printed list of an area (ADR-0048). Necessity, who may receive it, how the paper is kept and when it is destroyed. The Handoff Export and Emergency Access this item first covered are not part of the product. | 0010, 0030, 0048 | Legal/PDPA officer, Product Owner | Open; needed before printing is built | Approved rules. | Production Readiness Sign-off |
| OI-27 | The health officer's endorsement of who is in the Vulnerable Group and the At-Risk Group, and of the Moving Order, as the Product Owner decided them in ADR-0047 and ADR-0048. It takes the place of the criteria for ADL, Flood and PM2.5 (OI-24 to OI-26), which are not part of the product. | 0034, 0047, 0048 | Health officer | Open | Signed-off, versioned criteria. | Final Architecture Sign-off |
| OI-17 | Approve or refuse External Navigation that sends a Dwelling's location to an outside service. | 0031 | Legal/PDPA officer | Open; disabled by default | Written decision. | Feature approval (External Navigation) |
| OI-68 | The Processing Declaration of Care Map for the Population Copy and the Added People, with its Purpose and Legal Basis Review; the names and numbers of the Three Doctors and of Health Volunteers as data of third parties; the Privacy Notice and Data Subject Requests for everyone listed; the source in the External Service Registry with the office's right to call it. | 0010, 0044, 0048 | Product Owner, Legal/PDPA officer | Open; the Product Owner extended the risk acceptance of ADR-0035 on 2026-12-25, and stated on 2026-12-26 that, as an officer of the Ministry of Public Health, they have been approved to access both systems (ADR-0051) | The approved declaration and the registry entry. | Production Readiness Sign-off |
| OI-86 | The District Health Office's written approval for an AI agent to read records of real people: which fields, for what purpose and until when, which provider and kind of account, and what the provider does with what it is sent. It needs the person responsible for PDPA to be named first (OI-07). | 0051 | District Health Office, Product Owner | Open. Until it is closed no AI agent reads a record of a real person. A draft is in `docs/legal/ai-reading-approval-request.md` | The position that approved it, the day and where the paper is kept; no person's name. | An AI agent reading any record of a real person |

## Signing in (ADR-0049, ADR-0050)

| ID | Item | ADR | Owner | Status | Required evidence | Blocking gate |
|---|---|---|---|---|---|---|
| OI-69 | Whether Google reports two-step verification to Care Map. | 0045, 0050 | Operator | Open; needed only if Care Map relies on Google's report, which ADR-0050 does not propose. Google's documents, read on 2026-12-26: it is reported only to a published and verified application with the setting on, and may be missing even when asked for | The Product Owner's answer on who asks for the Second Factor. If Google: a dated note under `docs/research/` of a trial. | Real sign-in |
| OI-70 | Try whether Google will send its answer in the body of a request and not in a URL. | 0045 | Operator, Developer | Open. Google's reference, read on 2026-12-26, lists `form_post` as supported; not tried, nor checked against the library | A dated note under `docs/research/`. | Real sign-in |
| OI-71 | Establish what must be done for anyone with a Google account to be able to try to sign in. | 0045 | Operator | Open. Google's documents, read on 2026-12-26: the application is set to "In production"; asking only for name and e-mail address, it need not be verified. Not tried, nor on a `workers.dev` address | A dated note under `docs/research/`. | Real sign-in |
| OI-72 | Decide how requests from strangers are limited before they count against the free tier, once no gateway stands in front. | 0030, 0045, 0050 | Developer, Operator | Open. Proposed: Cloudflare's rate limiter inside Care Map, 60 a minute for one address on the sign-in routes, and no database read for a request with no session. Whether that limiter is on the free plan is not confirmed. A `workers.dev` address has no outer layer (OI-84) | The limit, what it is keyed on and where it is applied. | Real sign-in |
| OI-83 | Whether staff may also sign in through the Ministry of Public Health's own sign-in: which addresses it accepts, `workers.dev` and `localhost` among them; what it says about the person, since an account is entered by e-mail address; whether it has a second factor and reports it; and whether there is a test system. | 0050 | Product Owner, Operator | Open; set aside for now by the Product Owner. No public document of it was found on 2026-12-26 | The answer of the Ministry's ICT to a letter. | None |
| OI-84 | Look again at a domain of the office's own in place of the `workers.dev` address: Cloudflare recommends one for production, and only there can its rate limiting rule stop a stranger's request before it counts. | 0050 | Product Owner, Operator | Open; `workers.dev` for now | The decision. | Production Readiness Sign-off |
| OI-33 | Evaluate database-level enforcement of an append-only audit log on D1 and a tamper-evident mechanism; state the limits for anyone with direct database access. | 0049 | Developer | Open in part. What the database refuses, and what it cannot stop, is in `docs/research/append-only-audit-log-on-d1.md` (`9GotStory/care-map#354`). Whether tampering by someone with database access must also show, which needs a copy kept elsewhere, was put off by the Product Owner on 2026-12-26 until before real data; nothing is built for it meanwhile | The Product Owner's decision on a tamper-evident copy. | Final Architecture Sign-off |

## The source (step 3 of ADR-0049)

Before the Real-Data Gate Care Map connects to the source only on the Operator's machine (ADR-0051). OI-61 to OI-65 are answered by the Operator, there or from the office's own access to the source, as totals and observations and never a person's record.

| ID | Item | ADR | Owner | Status | Required evidence | Blocking gate |
|---|---|---|---|---|---|---|
| OI-61 | Establish whether the source lists everyone who lives in the district. | 0044 | Operator | Open. It lists every age: a count on 2026-12-25 in the copy `3doctor-dashboard` holds found about a tenth under 15, half aged 15 to 59 and two fifths aged 60 or over, with no birth year missing. The AI agent drafting ADR-0044 ran that count at the Product Owner's request; it returned totals and no record. Not compared with the civil registration | The comparison. | Production Readiness Sign-off |
| OI-62 | Establish whether ThaiPHC names a Service Unit for every village of the district. | 0007, 0044 | Operator | Open; `3doctor-dashboard` did not rely on that list. Care Map gives a village no unit when ThaiPHC names none, the District Health Office, or a unit it does not list in the district. It knows the office among the units by the type `สำนักงานสาธารณสุขอำเภอ`, as `3doctor-dashboard` does; not checked against ThaiPHC itself | The villages without a unit, or none; the type ThaiPHC states for the office; whether a village can have no number and a code can be listed twice, for either stops the update. | Production Readiness Sign-off |
| OI-63 | Establish which values the source's own status takes, and whether one says that a person died or moved out. | 0008, 0044 | Operator | Open | The list of values and what each means. | Production Readiness Sign-off |
| OI-64 | Establish whether the source's number for a person stays the same when the person is removed and added again. | 0006, 0044 | Operator | Open | The observed behaviour. | Production Readiness Sign-off |
| OI-65 | Measure how completely the source fills in the dependency level, the address, the diseases and the Three Doctors. | 0044 | Operator | Open | The share filled in, for each. | Production Readiness Sign-off |
| OI-66 | Confirm that a step of a Source Update started from Thailand always leaves Cloudflare from an address in Thailand. | 0012, 0030, 0044 | Developer, Operator | Open; the source accepts connections from Thailand only. Measured without calling the source | A record of runs and the country each left from. | Final Architecture Sign-off |
| OI-67 | Measure a Source Update, the first copy and a search of the district against the free tier's daily limits, on a synthetic copy of the source of the same size. | 0030, 0044 | Developer | Open | The measurements; ADR-0030 revisited if they do not fit. | Final Architecture Sign-off |
| OI-73 | Decide how a Source Update is started and what runs on a schedule; how the machine that starts each step, if there is one, proves itself to Care Map; and who holds its credential and the source's passwords, with their rotation. | 0044, 0049 | Product Owner, Developer, Operator | Open in part. Decided by the Product Owner on 2026-12-26 (`9GotStory/care-map#361`): for now a Source Update is started only on a developer's machine and in automated tests, from a synthetic source. The rest is decided when Care Map is to be connected to the real sources, and nothing is built for it ahead of time. Of the Product Owner's answer of 2026-12-25, the Access service token fell away with Cloudflare Access. The rest was: the machine sends no data and is answered with a state and counts only; the source's passwords stay secrets of the Worker, set by the Operator; the credential lasts a year and is replaced at once when the machine or the Operator changes or a leak is suspected; with no complete reading for two days the District Health Office is warned | The decision, and the custody procedure (OI-43). | Final Architecture Sign-off |
| OI-77 | Establish how many people the source lists for the office at an address outside the district, and whether the source accepts someone who lives in the district while registered elsewhere, or who has no national ID. Also, for ADR-0047: whether the source accepts a care level for a person who is not elderly, and how many people are in the Vulnerable Group and in the At-Risk Group. | 0044, 0046, 0047, 0048 | Operator | Open. Since ADR-0048 staff may add such a person as an Added Person; the questions about the source stand | The count, as a total, and the observed behaviour. | Production Readiness Sign-off |
| OI-79 | Measure what a Source Update asks of the source: the Ministry's population system gives a person's date of birth, address and Dependency Level one person at a time, so ADR-0048's seven days is roughly 4,700 forms a night. Establish whether the source bears it, and which account reads it. | 0044, 0048 | Operator, Developer | Open. Seven days is the drafter's figure | The measurement on a synthetic source of the district's size, and what the source's owner allows. | Production Readiness Sign-off |
| OI-36 | Find a synthetic identifier namespace, or a confirmed set of test identifiers, that cannot match a real person. | 0018 | Developer | Open; needed by step 3 | The scheme and the evidence that it is safe. | Final Architecture Sign-off |

## The map (step 4 of ADR-0049)

| ID | Item | ADR | Owner | Status | Required evidence | Blocking gate |
|---|---|---|---|---|---|---|
| OI-35 | Compare direct tile access, a Worker tile proxy and a self-hosted regional basemap; choose a map provider. | 0031 | Developer, Product Owner | Open in part. On 2026-12-26 (ADR-0049) the Product Owner chose MapLibre GL JS as the library. The background is decided by a throwaway prototype: a vector background kept inside Care Map first, and OpenStreetMap's tiles, with Longdo Map as a spare, if Thai labels cannot be read on it. Whether OpenStreetMap shows the district's village roads and streams well enough is looked at in the prototype. ADR-0047 needs the background before the Incident Map screen | Spike note weighing privacy, licensing, attribution, performance, availability, storage and quota; entry in the External Service Registry. | Final Architecture Sign-off |

## Readiness for production

| ID | Item | ADR | Owner | Status | Required evidence | Blocking gate |
|---|---|---|---|---|---|---|
| OI-38 | Work out how a Release is promoted from staging to production on Workers so that what was verified is what is deployed. The template's workflows are present and switched off. | 0049 | Developer | Open | The pipeline demonstrated on staging. | Production Readiness Sign-off |
| OI-41 | Capacity testing with Synthetic Data simulating heavy use during an incident, including audit write volume against the free-tier quotas; set warning and critical thresholds. | 0030 | Developer, Operator | Open | Test report and the thresholds. | Production Readiness Sign-off |
| OI-42 | Backup and recovery runbook, including backup frequency, with a restore tested using Synthetic Data and the check against the Disposition Record. | 0030 | Operator, Developer | Open | Runbook and the record of a tested restore. | Production Readiness Sign-off |
| OI-43 | Key management procedures: recovery, rotation, revocation and response to compromise, for the secrets of the sign-in and the source's passwords. | 0049 | Operator | Open. No key of a Person Identifier is kept: they are not encrypted (ADR-0049) | Procedures and a tested rotation. | Production Readiness Sign-off |
| OI-44 | Incident response runbook; RPO and RTO endorsed by the office. | 0030 | Operator, District Health Office | Open | Runbook and the endorsed figures. | Production Readiness Sign-off |
| OI-45 | Account procedures: onboarding, offboarding, identity recovery, session policy and two-step verification for every user. | 0049 | Operator | Open | Procedures. | Production Readiness Sign-off |
| OI-46 | Review the observability configuration and automatic request logging before production. | 0049 | Developer, Operator | Open | Configuration reviewed; logs shown to hold no personal data. | Production Readiness Sign-off |
| OI-47 | Migration tool rehearsed with Synthetic Data, and a detailed migration and cutover plan written. | 0026 | Developer, Operator | Open; planned for when the new system is ready. ADR-0044 (2026-12-25): the legacy file supplies only what Care Map records, matched to Population Records by national ID; it no longer supplies the people. | Rehearsal record with every source row accounted for; the plan. | Production Readiness Sign-off |
| OI-48 | Security, privacy, UAT, accessibility (WCAG 2.2 AA) and design verification, including what automated checks cannot judge. | 0034 | Product Owner | Open | Verification records. | Production Readiness Sign-off |
| OI-54 | Set the review rounds of the Audit Log: printing and suspicious access patterns. | 0049 | Product Owner, Operator | Open | The schedule and who carries out each review. | Production Readiness Sign-off |

## Closed by step 3

- **OI-81** (whether Care Map reads the Ministry's population system itself): it does, and does not take the copy of `3doctor-dashboard`. The Product Owner's decision of 2026-12-26 (`9GotStory/care-map#361`, ADR-0049). That two systems of one office read the same register is a cost OI-79 measures.

## Closed by the rebuild

- **OI-37** (what is recorded about looks at data) and **OI-52** (roles and permissions): answered by ADR-0049, one Audit Log entry for one action and rights from the role alone.
- **OI-55** (the template's ADRs): they are in `docs/template/adr/` and in force for the structure of the code.
- **OI-75** (documents that described the earlier model): rewritten or archived with the replacement.
