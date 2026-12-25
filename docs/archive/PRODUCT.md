# Product

<!-- impeccable:product-schema 1 -->

Product record for the replatformed Care Map. It states product truth only; visual decisions belong to the new `DESIGN.md` (ADR-0027). Terms in `code style` are defined in `GLOSSARY.md`, and the ADRs in `docs/adr/` govern where this file and an ADR differ.

## Platform

web

## Stack

Decided by the architecture, not here: a React web application on Cloudflare Workers + D1 as the `Working Target` (ADR-0012), built on a pinned snapshot of `react-cf-d1-starter-template` once adoption is unblocked (ADR-0017), with Tailwind CSS v4 and shadcn/ui (ADR-0027). One responsive web application serves desktop and mobile browsers; there is no native app.

## Users

V1 has three kinds of user (ADR-0009). Two are primary, with different jobs:

- **`Service Unit Staff`** (staff of a รพ.สต. or hospital in Song district) keep the records of the people their unit is responsible for current: registering people, recording assessments, residence and care network, and correcting what has changed. They work at a desk in the unit and in the field on a phone during home visits.
- **`District Health Office Staff`** (สสอ.สอง) see the whole district, resolve what no unit has claimed (`Unassigned` people, `Data Quality Review`), and coordinate the response when a flood or a PM2.5 episode happens.

**`System Administrator`** manages accounts and configuration and is a secondary user. An administrator sees no health data by default.

Health volunteers, caregivers and outside agencies have no accounts in V1. When responders need a list, they receive a `Handoff Export`.

## Product Purpose

Care Map keeps one `Vulnerable Person Registry` for Song district: who is vulnerable, where they live, who looks after them, which unit is responsible, and what health facts matter in a hazard. Hazard modules use that registry to plan care for the people they follow. Flood and PM2.5 are the first modules (ADR-0001, ADR-0002, ADR-0023, ADR-0024).

**Success is measured at the moment of a hazard.** When a flood comes or PM2.5 rises, the district office and the units can say quickly who needs help first, where they are and who is responsible. That only works if the registry was kept current in ordinary times, so routine upkeep is the means to that end. At no time may missing information pass for safety.

## Positioning

- One registry serves every hazard. A new module adds its own enrollment and risk assessment without changing the registry or the modules already there.
- It records what is not known. `Not Assessed`, unknown, not recorded, `Unassigned`, `Stale` and `Unavailable` are real states, shown as such. None is ever shown as safe, low, zero or good air.
- It is built for one district office and its service units, with responsibility, access and enrollment kept separate (ADR-0007, ADR-0009).
- It is not a population register, not a medical record system (ADR-0001), not multi-tenant (ADR-0032) and not usable offline in V1 (ADR-0030).

## Operating Context

- **Ordinary times.** Units register people and keep their records current. Data enters through the screens or through declared `Import Profiles` (ADR-0033). The district office follows coverage across units and resolves `Data Quality Review` items.
- **During a hazard.** The district office declares a `Flood Event` and tracks `Evacuation Priority` and `Evacuation Status` per person (ADR-0023). For PM2.5, the system detects a `PM2.5 Episode` from GISTDA readings and a person confirms it. People with a confirmed health need are followed individually, and everyone else is reached through `Area-based Protection` (ADR-0024, ADR-0025).
- **Place.** One deployment serves one district (Song, Phrae), with the geographic scope set in configuration (ADR-0032).
- **Connectivity.** Online only in V1 (ADR-0030). Field use on a phone is a requirement (ADR-0027).
- **Public.** A public dashboard shows only approved, precomputed and suppressed statistics, and stays off until approved (ADR-0021).
- **Predecessor.** The legacy Care Map (React on Cloudflare Pages, backed by Google Sheets) is a business reference and a one-off migration source only (ADR-0019, ADR-0026). Its capabilities are inventoried in `docs/legacy/feature-parity-checklist.md`.

## Capabilities and Constraints

Decided (see `docs/architecture/decision-index.md`):

- Access is deny-by-default in four dimensions: action, organisation, module and field. `Person Identifiers` are masked and revealed only on purpose (ADR-0009, ADR-0022).
- There is no automatic merge of people or dwellings. A person's status never changes because they are absent from a file, and a blank never clears a value.
- `Dependency Level` is always derived from the `ADL Assessment` and cannot be edited directly (ADR-0005).
- Contact with outside services is denied by default: no analytics, no external CDNs, and `External Navigation` is off (ADR-0031).
- Only `Synthetic Data` is used in design, testing and development (ADR-0018). Real data needs `Legal and Privacy Approval` and the Production Readiness Sign-off (ADR-0034).

Open, to be decided in product and design discovery (`docs/architecture/open-items.md`):

- V1 scope against the 22 legacy capabilities (OI-49).
- Information architecture, user journeys and critical workflows, before any screen design (OI-50).
- Roles and permission sets, including what a `Supporting Care Unit` may see (OI-52).
- Import Profiles (OI-51, depends on OI-22), starting `Vulnerability Groups` (OI-27) and published metrics (OI-16).
- Health criteria for ADL, Flood and PM2.5 (OI-24 to OI-26), set by health officers, not by design.
- Map provider and tile delivery (ADR-0031 spike).

## Brand Commitments

- **Name:** Care Map, unchanged from the legacy system. There is no logo; none is to be created without the Product Owner.
- **Owner:** สำนักงานสาธารณสุขอำเภอสอง (สสอ.สอง), Phrae.
- **Voice:** plain, polite Thai for health staff. Clear and calm, neither bureaucratic nor casual.
- **Family:** one of the office's systems alongside the ThaiPHC Portal. It should feel consistent with that portal without copying it (ADR-0027).
- The existing root `DESIGN.md` ("Apple-design-analysis") describes an unrelated product and is not a brand commitment; it was moved to `docs/legacy/apple-design-analysis.md` (ADR-0027).

## Evidence on Hand

- The architecture record: `GLOSSARY.md`, `docs/adr/`, `docs/architecture/`.
- The legacy application in `src/` and `docs/legacy/`, as reference for capabilities only.
- **Absent, and not to be fabricated:** real person data in any design or test artifact; approved health criteria or thresholds; usage figures, outcomes or testimonials; a logo or other brand assets; approved public metrics.

## Product Principles

1. **Ready for the hazard.** Every routine screen exists so that the emergency view is right when it is needed.
2. **Unknown is never safe.** Missing, stale and unassessed are stated plainly and are never counted as a good result.
3. **Responsibility is visible.** For every person it is clear which unit is responsible, and when none is.
4. **People, not records.** A person is never merged, removed or reclassified silently. Changes are deliberate, attributable and reversible where the ADRs allow.
5. **Least exposure.** Show the data a duty needs and nothing more. Nothing leaves the system unless it has been approved.

## Accessibility & Inclusion

- WCAG 2.2 AA (ADR-0027).
- Colour is never the only signal. Risk level, priority, operational status and data-quality status must be distinguishable from one another (ADR-0027).
- Thai is the primary language.
- The application must be usable on a phone in the field and on a desktop in the office.
