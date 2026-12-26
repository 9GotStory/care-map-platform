---
status: accepted
---

# Contact with outside services is denied by default, in the browser and on the server

A map-centred application sends data out without anyone intending it. The legacy system loads map tiles straight from OpenStreetMap's servers, so each time a member of staff zooms to someone's house an outside server sees that location, the zoom level and the staff member's IP address. Its "open in Google Maps" links send a patient's exact home coordinates to Google from three screens. The starter template has no Content Security Policy and sets security headers on `/api/*` only. None of this passes through authorization, the audit log or the handoff export rules, because it happens in the browser. ADR-0010 makes every module declare its authorised recipients but did not cover what the browser sends by itself.

Contact with any outside service is therefore denied by default, for the browser and for server-side integration alike. An `External Service Registry` lists each permitted service with its provider, purpose, allowed domains, data transmitted and approval status.

## Considered Options

- **Allow common third-party conveniences (CDN fonts, analytics, direct map links):** Rejected. V1 uses no third-party analytics, tracking scripts or external CDN.
- **Decide the map provider and tile delivery now (direct, proxied through a Worker, or self-hosted):** Deferred to a technical spike; the proxy option also costs Worker request quota.

## Consequences

Policy

- A service that receives personal data, or data linkable to a person, must be in a `Processing Declaration` and pass the legal and privacy review.
- A new external service is added only after architecture, security and privacy review.

Browser

- A Content Security Policy covers the whole application. Fonts, scripts, icons and static assets are self-hosted. A referrer policy prevents URLs disclosing information.
- CSP alone is not assumed to prevent all external navigation.
- Fitness functions and real-browser network tests check for external requests.

Maps

- The basemap is separate from the sensitive person and dwelling layers. No `Person ID`, `Person Identifier`, name or health data is ever sent to a map provider.
- Permitted administrative boundary data is self-hosted.
- A technical spike compares direct tile access, a Worker tile proxy and a self-hosted regional basemap, weighing privacy, licensing, attribution, performance, availability, storage and free-tier quota.
- A proxy, if chosen, forwards no credentials, cookies or user-identifying data it does not need, and is not an open proxy.
- No map provider or tile delivery architecture is chosen here, and no map server or extra infrastructure is built without need.

External navigation

- `External Navigation` that sends a `Dwelling`'s location is disabled by default until `Legal and Privacy Approval`.
- If approved, it needs its own permission, the user's confirmation and an audit event before any data leaves.
- No health data or other identifying data travels with the location.
- No location is sent automatically to an external routing or geocoding service.

Verification

- The `External Service Registry`, the CSP, browser network requests and sensitive-data leakage are all checked, using `Synthetic Data` only.
