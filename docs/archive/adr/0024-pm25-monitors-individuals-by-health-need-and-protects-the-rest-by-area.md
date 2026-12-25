---
status: accepted
---

# PM2.5 monitors individuals with a confirmed health need and protects everyone else by area

**Amended by ADR-0044 (2026-12-25):** a fourth Vulnerability Group, Individual Follow-up Need, admits the young child with asthma. The Product Owner's direction for the PM2.5 criteria awaits the health officer (OI-26). The text below records the original decision.

**Set aside by ADR-0046 (2026-12-25):** Care Map's product is the Incident Map, and PM2.5 Episodes and Individual Monitoring are not part of it now. The decision is not reversed; what is built of it stays until OI-76 is decided.

The legacy system has nothing about PM2.5, so there are no business rules to carry over. PM2.5 differs from flooding in one way that shapes the module: smoke affects a whole area at once, so where someone lives cannot select who to follow, as it does for Flood (ADR-0023). Only health can. The official risk groups are broad (young children, pregnant women, older people, people with heart or respiratory disease); enrolling them all individually would grow the registry from hundreds of people to thousands and turn it into the population register that ADR-0001 rules out. The PM2.5 `Module` therefore works in two ways: `Individual Monitoring` for people whose vulnerability and need for one-by-one follow-up are confirmed, and `Area-based Protection` for the general public and at-risk people who are not registered.

## Considered Options

- **Enrol individually everyone in the broad official risk groups:** Rejected because it holds data on many people the module would never contact one by one, against data minimisation.
- **Enrol nobody new and use only people already registered:** Rejected because it leaves out the case that motivated ADR-0001, a young child with asthma.

## Consequences

Enrollment

- `Enrollment Criteria` rest on vulnerability and the need for individual follow-up, under criteria approved by the responsible health officer. They are not limited to people with a diagnosis, where a confirmed health reason and need exist.
- Age or pregnancy alone never enrols anyone.
- Eligibility, `Module Enrollment` and `Hazard Risk Assessment` are separate. The criteria are versioned.

Individual monitoring

- The module uses `Vulnerability Membership`, `Health Profile`, `Residence` and `Care Network` through the registry's `Public Contract`.
- It keeps a `Monitoring Record`: follow-up, protective measures, advice and referral outcomes. `Warning-sign Screening` is recorded only as far as follow-up and referral need.
- It is not a diagnostic system, a treatment record or a second medical record.
- Health facts that are shared belong to the registry's `Health Profile`, as the existing boundaries say.

Area-based protection

- No `Person` record is created in order to deliver area-level measures.
- Statistics of people under `Individual Monitoring` are kept apart from counts of at-risk population in an area; the two are never reported as one population.

Data governance

- New `Vulnerability Groups` and memberships go through the registry (ADR-0002). New health data arrives with a `Source Record`, provenance and `Data Quality Review`.
- Importing lists of people with chronic disease requires a `Purpose and Legal Basis Review` (ADR-0010). Whole medical records are never imported to select people where the specific data needed will do.
- Adding criteria, or groups of people to follow, must not require a change to the core registry schema.

Not decided here, pending the research results and sign-off by the responsible officer: the list of medical vulnerabilities, PM2.5 numeric thresholds and the frequency of follow-up.
