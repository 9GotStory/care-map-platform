# Product

<!-- impeccable:product-schema 1 -->

Product record for Care Map. It states product truth only; visual decisions belong to `DESIGN.md` (ADR-0027). Terms in `code style` are defined in `GLOSSARY.md`, and the ADRs in `docs/adr/` govern where this file and an ADR differ. The product as it was described before 2026-12-25 is in `docs/archive/PRODUCT.md`.

## Platform

web

## Stack

A React web application on Cloudflare Workers + D1 as the `Working Target` (ADR-0012), with Tailwind CSS v4 and shadcn/ui (ADR-0027). One responsive web application serves desktop and mobile browsers; there is no native app.

## Users

- **`Service Unit Staff`** (staff of a รพ.สต. or hospital in Song district) see the people of their own unit and of its `Service Area`.
- **`District Health Office Staff`** (สสอ.สอง) see the whole district.
- **`System Administrator`** manages accounts and sees no health data by default.

Health volunteers, caregivers and outside agencies have no accounts.

## Product Purpose

Care Map is the `Incident Map` of Song district (ADR-0046, ADR-0047): a map that staff open when something happens, such as a flood, a landslide or a wildfire, to see who lives in the area, who must be moved first and where to.

It asks no step of anyone during an incident. Nobody is registered, enrolled, reviewed or given a status, and nothing about the incident is recorded.

## Positioning

- People come from the Ministry's population system, and villages, service units and `Health Volunteers` from ThaiPHC, as a read-only `Population Copy` (ADR-0044). A mistake is corrected there, never in Care Map.
- Care Map adds three things the sources do not hold: where a house stands, the `Risk Areas` of each unit, and the `Evacuation Places` people are moved to.
- It is not a registry to keep up, not an event tracker and not a medical record.
- It is built for one district office and its service units (ADR-0032), online only (ADR-0030).

## Operating Context

- **When something happens.** A warning reaches staff from outside Care Map. They open the map, which shows the district with its `Risk Areas`, its `Evacuation Places` and the houses of the `Vulnerable Group` (bed-bound and home-bound). They choose an area: a Risk Area, a `Temporary Area` drawn on the spot, or a village from the list. The map counts everyone there, the Vulnerable Group and the `At-Risk Group` (the elderly and young children), lists the people in `Moving Order` with their telephone and their `Three Doctors`, and shows where to move them.
- **In ordinary times.** Each service unit draws the Risk Areas of its own area, enters the Evacuation Places, and sets the location of houses, with the phone at the house or by a pin on the map. The houses of the two groups come first, those nearest a Risk Area before the others. People of the two groups whose house has no location are counted by village and said separately.
- **Place.** One deployment serves one district (Song, Phrae), with the geographic scope set in configuration (ADR-0032, ADR-0043).

## Capabilities and Constraints

Decided:

- Access is deny-by-default. `Person Identifiers` are masked and revealed only on purpose, and every look at a person's data is in the `Audit Log` (ADR-0009, ADR-0022, ADR-0029).
- Contact with outside services is denied by default (ADR-0031).
- Only `Synthetic Data` is used in design, testing and development (ADR-0018). Care Map connects to the real source only after the `Real-Data Gate` (ADR-0034, ADR-0044).

Known limits:

- Someone the source does not mark as bed-bound or home-bound is not in the `Vulnerable Group`, and Care Map has nowhere to mark them. Whether the source accepts a level for a person who is not elderly is not yet known (OI-77).
- Inside an area only located houses are counted by position. Everyone else is counted by village, and a village has no outline on the map (OI-78).
- Someone the source does not list at an address in the district is not on the map.
- What only staff know (a medical device at home, how a person can be moved, a caregiver in the house) is not on the map.
- The map built so far draws the district's boundaries and no roads. The Incident Map needs a background with roads and rivers, whose provider is not chosen (OI-35).

Open:

- What becomes of what was built before ADR-0046 and is not part of this product: registration, memberships, the work queues, the Flood Module and the PM2.5 Module (OI-76).

## Brand Commitments

- **Name:** Care Map. There is no logo; none is to be created without the Product Owner.
- **Owner:** สำนักงานสาธารณสุขอำเภอสอง (สสอ.สอง), Phrae.
- **Voice:** plain, polite Thai for health staff. Clear and calm, neither bureaucratic nor casual.
- **Family:** one of the office's systems alongside the ThaiPHC Portal. It should feel consistent with that portal without copying it (ADR-0027).

## Evidence on Hand

- The decisions: `GLOSSARY.md`, `docs/adr/`, `docs/architecture/`. The Spec is `9GotStory/care-map#352`.
- **Absent, and not to be fabricated:** real person data in any design or test artifact; usage figures, outcomes or testimonials; a logo or other brand assets.

## Product Principles

1. **Look, do not keep up.** The map is ready when it is opened, and asks nothing in return.
2. **Unknown is never safe.** A person whose house has no location is counted as such, never left out.
3. **The source is the reference.** Care Map shows what the source states and says how old its copy is.
4. **Least exposure.** Show the data a duty needs and nothing more. Nothing leaves the system unless it has been approved.

## Accessibility & Inclusion

- WCAG 2.2 AA (ADR-0027).
- Colour is never the only signal.
- Thai is the primary language.
- The application must be usable on a phone in the field and on a desktop in the office.
