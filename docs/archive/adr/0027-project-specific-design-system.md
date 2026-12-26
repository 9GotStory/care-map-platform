---
status: accepted
---

# Care Map gets its own PRODUCT.md and DESIGN.md; the existing DESIGN.md is legacy reference

The `DESIGN.md` at the root of this repository does not describe Care Map. It is named `Apple-design-analysis`, never mentions patients, maps or health, and its "Known Gaps" discuss Apple's homepage video and product photography. The legacy UI did take its colours from it, but as the design authority for the new platform it would make the design tooling check every screen against the specification of a marketing site. Fedora Handbook v1.3.0 makes `DESIGN.md` per project and committed. The new platform therefore gets a new `PRODUCT.md` and a new `DESIGN.md` written for Care Map, and that `DESIGN.md` is the canonical design authority. The existing file moves to `legacy/` as reference only. (It was moved to `docs/legacy/apple-design-analysis.md` on 2026-12-09, renamed so that design tooling does not take it for an active `DESIGN.md`.)

## Considered Options

- **Keep the existing DESIGN.md:** Rejected for the reason above.
- **Share the ThaiPHC Portal's design system as is:** Rejected. The Portal serves the same office and is used as a design reference for consistency across the organisation's systems, but it has no answer for maps, field use on a phone or emergency states.

## Consequences

Foundation

- Tailwind CSS v4 and shadcn/ui are used, as in the template's technical foundation.

Workflow

- The canonical role matrix of Fedora Handbook v1.3.0 applies: `impeccable` for primary design, visual quality and the global design hooks; `frontend-design` for creative direction; `web-design-guidelines` for web standards and accessibility; `playwright-cli` for real-browser verification.
- The global skills and global design hooks already installed are used. No project-level duplicate of that workflow is created, and `.impeccable/` is not committed.

Requirements

- Thai is the primary language.
- Desktop for office work and mobile for field work are both supported, with priority on map-centred workflows and operation in emergencies.
- Risk level, priority, operational status and data-quality status are kept visibly distinct.
- Colour is never the only signal. Accessibility meets WCAG 2.2 AA.
- Shared UI components and design tokens give every `Module` one standard, and adding a module must not break the consistency of the design system.
- Only `Synthetic Data` is used in design and testing (ADR-0018).
- Those requirements that can be checked automatically are rules in the Architecture Rule Catalog: accessibility checks in a real browser, no state conveyed by colour alone, and use of the shared tokens and components. What automation cannot judge is covered by accessibility and design verification with recorded evidence.

Approval

- Product and design discovery starts after the Provisional Architecture Sign-off (ADR-0034).
- Information architecture, user journeys and critical workflows are settled before screens are designed.
- The product owner's visual sign-off is required before a design direction is used to build real screens.

Not decided here, left to product and design discovery: colours, typography, layout, navigation and dashboard form.
