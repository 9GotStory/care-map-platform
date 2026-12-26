# Phase Handoff: Architecture Discovery to Product and Design Discovery

Written at the closeout of architecture discovery, which was formally closed on 2026-12-08 (OI-58), for whoever carries out product and design discovery next, person or agent. It states what is decided, what is open and what must be preserved. It adds no decision; the ADRs govern. Where a constraint below comes from the project brief or the tooling check and not from an ADR, it says so.

## Where things stand

- **Sign-off.** Provisional Architecture Sign-off has been given by the Product Owner (ADR-0034), with ADR-0010 still proposed. Final Architecture Sign-off and Production Readiness Sign-off have not been reached.
- **What that permits.** Product and design discovery, technical spikes, specification, ticket planning, and development with `Synthetic Data`, each within the limits of the relevant ADR.
- **What is still blocked.**
  - Connecting to the real GISTDA source, including the live connectivity spike (OI-34), until its terms of use and the right to call its endpoints are checked (OI-20); the PM2.5 domain may be developed against a mock data provider.
  - Template adoption, until the privacy review of ADR-0018 is closed (OI-01, OI-02).
  - Pushing any new branch, until the Cloudflare Pages integration is checked (OI-03).
  - Production provisioning, production deployment, any processing of real data, and activating a module with real data. Real data needs `Legal and Privacy Approval`, the Production Readiness Sign-off and every approval specific to the module or feature (ADR-0034).
- **Not started.** Product and design discovery, `/to-spec` and implementation all await the Product Owner's next instruction.
- **Nothing is built.** There is no code for the new system. Every architecture rule is Planned.

## Read first

1. `GLOSSARY.md` — use these terms exactly, and the `_Avoid_` lists matter. In particular: `Person`, not patient; `Service Unit`, not hospital; `Dwelling`, not household; `Activated` for a module, `Active` for a person's registration.
2. `docs/architecture/overview.md`, then `docs/architecture/decision-index.md`.
3. `docs/architecture/open-items.md`, section "Product and design discovery".
4. `docs/legacy/feature-parity-checklist.md`.

## Decided, and not to be reopened without the Product Owner

| Area | What is fixed | ADR |
|---|---|---|
| Who is in the registry | People with a vulnerability membership in Song district; never the whole population; never a medical record. | 0001 |
| Registry model | Person, identity and identifiers, dwelling and residence, care network, care responsibility, health profile, memberships, registration and vital status. | 0002 to 0008 |
| Missing information | "Not assessed", "unknown", "not recorded", "unassigned", "suppressed", "stale" and "unavailable" are real states. None is ever shown as safe, low, zero or good. | 0002, 0003, 0005, 0007, 0021, 0025 |
| No silent automation | No automatic merge of people or dwellings, no status change from absence in a file, no blank clearing a value, no legacy value promoted to a confirmed assessment. | 0004, 0005, 0006, 0008, 0023, 0033 |
| Users in V1 | Service Unit Staff, District Health Office Staff and System Administrator only. No accounts for health volunteers, caregivers or outside agencies. | 0009 |
| Access | Deny by default; permissions in four dimensions; administrators see no health data by default; identifiers masked. | 0009, 0020, 0022 |
| Modules | Flood and PM2.5 first; each owns its enrollment and risk assessment; modules are activated separately. | 0002, 0015, 0023, 0024 |
| Public dashboard | Kept, but only approved precomputed statistics, and off until approved. No metric editor. | 0021 |
| Data entry | Screens and declared import profiles under the same rules. Direct database editing is not a normal operating procedure. | 0033 |
| Outside services | Denied by default. External navigation off. No analytics or CDNs. | 0031 |
| Availability | Online only in V1. | 0030 |
| Scope of place | One district per deployment. | 0032 |

## Open, and yours to decide in this phase

These are in `docs/architecture/open-items.md`; the main ones:

- **V1 scope** against the 22 legacy capabilities (OI-49).
- **`PRODUCT.md`, information architecture, user journeys and critical workflows, then `DESIGN.md`**, with the Product Owner's visual sign-off before real screens are built (OI-50). Colours, typography, layout, navigation and dashboard form are all undecided.
- **Roles and permission sets**, including what a `Supporting Care Unit` may see (OI-52).
- **Import profiles**, which depend on learning where ADL and chronic-disease data come from (OI-22, OI-51).
- **Starting `Vulnerability Groups`** beyond bed-bound and home-bound (OI-27).
- **Published metrics and their presentation** (OI-16).

Decisions that belong to others, which product discovery should request early because they shape the screens: health criteria for ADL, Flood and PM2.5 (OI-24 to OI-26), and what Phrae provincial health office requires (OI-21).

## Constraints to keep

**Data**

- `Synthetic Data` only, in design, testing, development and staging. Real personal data is never used to test the UI or produce design artifacts (ADR-0018).
- A random 13-digit number that passes the check digit is not safe synthetic data (ADR-0022, OI-36).
- From the discovery-phase rules of the project brief: no personal data, endpoint URL or secret goes into a document, a commit, a log or a message to an outside service.

**Design requirements already set (ADR-0027)**

- Thai first. Desktop for office work, mobile for field work. Map-centred workflows and emergency operation have priority.
- Risk level, priority, operational status and data-quality status must look different from one another.
- Colour is never the only signal. WCAG 2.2 AA.
- One set of shared components and tokens for every module.
- Tailwind CSS v4 and shadcn/ui, as in the template.

**Workflow**

- From the project brief, not an ADR: Matt Pocock skills drive discovery, domain modelling, ADRs, specification, tickets and TDD. From the tooling check of 2026-12-08: `/grill-with-docs`, `/to-spec`, `/to-tickets`, `/triage` and `/implement` must be typed by the user; an agent cannot invoke them.
- Design follows the Fedora Handbook v1.3.0 role matrix (ADR-0027): `impeccable` (primary design, visual quality, global hooks), `frontend-design` (creative direction), `web-design-guidelines` (standards and accessibility), `playwright-cli` (real-browser verification). The global skills and hooks are used as installed; `.impeccable/` is never committed. See OI-06 for a known difference between the installed hooks and the handbook.
- The existing `DESIGN.md` at the repository root describes an unrelated product and is not the design authority. It moved to `docs/legacy/apple-design-analysis.md` on 2026-12-09 (ADR-0027).
- From the domain-modelling practice used in discovery, not an ADR: a new domain term or a change to a decision goes into `GLOSSARY.md` or a new ADR at the time, not afterwards.

**Repository and operations**

- Work on a branch, never on `main`; `main` is the legacy system until cutover (ADR-0017).
- Do not commit, push or merge without the Product Owner's approval (ADR-0034). Production deployment is approved and carried out by the `Operator` (ADR-0028). An AI agent never deploys and never runs remote database operations.
- Legacy production is not changed. Legacy findings go to `docs/legacy/security-risk-register.md`.
- Issues live in GitHub Issues for this repository (`docs/agents/issue-tracker.md`).

## Suggested order of work

1. Check the Pages integration (OI-03), which gates the first push of any new branch, and close the privacy review (OI-01), which gates template adoption.
2. Send the legal and privacy questions now; they have the longest lead time (OI-07 to OI-10).
3. Product discovery: `PRODUCT.md`, V1 scope, journeys and critical workflows.
4. Design discovery and visual sign-off.
5. In parallel, the architecture-critical technical spikes (OI-30 to OI-37).
6. Specification (`/to-spec`), then tickets (`/to-tickets`).
