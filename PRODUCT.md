# Product

<!-- impeccable:product-schema 1 -->

Product record for Care Map. It states product truth only; visual decisions belong to a new `DESIGN.md`, written when the map screen is designed (ADR-0049); the earlier one is `docs/archive/DESIGN.md`. Terms in `code style` are defined in `GLOSSARY.md`, and the ADRs in `docs/adr/` govern where this file and an ADR differ. The product as it was described before 2026-12-25 is in `docs/archive/PRODUCT.md`.

## Platform

web

## Stack

A React web application on Cloudflare Workers + D1 as the `Working Target`, with Tailwind CSS v4 and shadcn/ui, in the structure of the starter template (ADR-0049). One responsive web application serves desktop and mobile browsers; there is no native app.

## Users

- **`Service Unit Staff`** (staff of a รพ.สต. or hospital in Song district) see the people of their own unit and of its `Service Area`, set the location of houses, and add a person the source does not list.
- **`District Health Office Staff`** (สสอ.สอง) see the whole district. Only they draw on the map and enter the places people are moved to.
- **`System Administrator`** manages accounts. The mark stands beside a staff role or alone, and alone it sees nobody's data.

Health volunteers, caregivers and outside agencies have no accounts.

## Product Purpose

Care Map is the `Incident Map` of Song district (ADR-0046, ADR-0047, ADR-0048): a map that staff open when something happens, such as a flood, a landslide or a wildfire, to see who lives in the area, who must be moved first and where to.

It asks no step of anyone during an incident. Nobody is enrolled, reviewed or given a status, and nothing about the incident is recorded.

## Positioning

- People come from the Ministry's population system, and villages, service units and `Health Volunteers` from ThaiPHC, as a read-only `Population Copy` (ADR-0044). A mistake is corrected there, never in Care Map.
- Care Map adds four things the sources do not hold: where a house stands, the `Risk Areas` of the district, the `Evacuation Places` people are moved to, and each `Added Person`, someone the source does not list in the district.
- It is not a registry to keep up, not an event tracker and not a medical record.
- It is built for one district office and its service units (ADR-0032), online only (ADR-0030).

## Operating Context

- **When something happens.** A warning reaches staff from outside Care Map. They open the map, which shows the district with its `Risk Areas`, its `Evacuation Places` and the houses of the `Vulnerable Group` (bed-bound and home-bound). They choose an area: a Risk Area, a village from the list, or, for the District Health Office, a `Temporary Area` drawn on the spot. The map counts everyone there, the Vulnerable Group and the `At-Risk Group` (the elderly and young children), lists the people in `Moving Order` with their telephone and their `Three Doctors`, and shows where to move them. The list of an area can be printed, for when there is no signal.
- **In ordinary times.** The District Health Office draws the Risk Areas and enters the Evacuation Places, told by each service unit where its area is at risk. Staff set the location of houses, with the phone at the house or by a pin on the map, and add a person the source does not list, who carries the badge `Unlisted` or `From Outside the District`. The houses of the two groups come first, those nearest a Risk Area before the others. People of the two groups whose house has no location are counted by village and said separately.
- **Place.** One deployment serves one district (Song, Phrae), with the geographic scope set in configuration (ADR-0032, ADR-0043).

## Capabilities and Constraints

Decided:

- Access is deny-by-default, and what a user may do comes from their role. No screen shows a national ID. Every look at a person's data is in the `Audit Log` (ADR-0048, ADR-0049).
- An outside service is contacted only when it is named and weighed (ADR-0049).
- Screens are designed from what the real sources hold, which Care Map reads on the `Operator`'s machine only until the `Real-Data Gate`. Tests, and everything in this repository, use `Synthetic Data` only (ADR-0018, ADR-0051).

Known limits:

- Someone the source lists and does not mark as bed-bound or home-bound is not in the `Vulnerable Group`, and Care Map has nowhere to mark them. Whether the source accepts a level for a person who is not elderly is not yet known (OI-77).
- A pregnant woman, a person with a disability and a person who depends on a medical device are in neither group: the sources do not say so, and nothing is typed in Care Map about a person the source lists.
- Inside an area only located houses are counted by position. Everyone else is counted by village; a village has no outline on the map, so whoever draws an area confirms its villages.
- Someone the source does not list in the district is on the map only once staff add them.
- A change at the source may take up to seven days to show (OI-79).
- There is no way to use the map without a connection. A printed list serves then.
- The Incident Map needs a background with roads and rivers. The map is drawn with MapLibre GL JS, and a prototype decides the background (ADR-0049, OI-35). A phone that cannot start the map has the list and the counts only.

Open:

- Nearly all of it is still to be built. A developer signs in as a `Test Identity`, a `System Administrator` manages accounts on a screen, `Service Unit Staff` among them, and both are in the `Audit Log`. The villages and `Service Units` are copied from a synthetic ThaiPHC (step 3 of ADR-0049). The people and the map follow, in that order; staff sign in with Gmail and a `Second Factor` before anyone uses Care Map (ADR-0050).

## Brand Commitments

- **Name:** Care Map. There is no logo; none is to be created without the Product Owner.
- **Owner:** สำนักงานสาธารณสุขอำเภอสอง (สสอ.สอง), Phrae.
- **Voice:** plain, polite Thai for health staff. Clear and calm, neither bureaucratic nor casual.
- **Family:** one of the office's systems alongside the ThaiPHC Portal. It should feel consistent with that portal without copying it.

## Evidence on Hand

- The decisions: `GLOSSARY.md`, `docs/adr/`, `docs/architecture/`. The Spec is `9GotStory/care-map#352`.
- **Absent, and not to be fabricated:** real person data in any design or test artifact; usage figures, outcomes or testimonials; a logo or other brand assets.

## Product Principles

1. **Look, do not keep up.** The map is ready when it is opened, and asks nothing in return.
2. **Unknown is never safe.** A person whose house has no location is counted as such, never left out.
3. **The source is the reference.** Care Map shows what the source states and says how old its copy is.
4. **Least exposure.** Show the data a duty needs and nothing more. Nothing leaves the system unless it has been approved.

## Accessibility & Inclusion

- WCAG 2.2 AA.
- Colour is never the only signal.
- Thai is the primary language.
- The application must be usable on a phone in the field and on a desktop in the office.
