# Legacy Feature Parity Checklist

The 22 user-facing capabilities of the legacy Care Map, as found in the discovery audit of commit `2d8e958` on 2026-12-08. ADR-0017 keeps this list so that dropping a capability is a decision and not an oversight.

**How to read it**

- This began as an inventory, not a scope. The Product Owner decided V1's scope against it on 2026-12-09 (OI-49), through `/grill-with-docs`; each status now says what V1 carries, changes or drops. The visual form is still for `DESIGN.md` and the Product Owner's visual sign-off (ADR-0027).
- "Bearing ADR" names decisions already made that constrain how a capability may return. Where an ADR already rules something out, the row says so.
- The legacy code is reference only (ADR-0019); parity means the capability, not the implementation.

| # | Legacy capability | Bearing ADR | Status |
|---|---|---|---|
| 1 | Public aggregate dashboard with no login: headline total, ADL split, stat tiles, per-subdistrict counts, freshness time. | 0021: only approved, precomputed, suppressed statistics; off until approved. | Not in V1 (Product Owner, 2026-12-09). ADR-0021's fallback applies: signed-out visitors see only the sign-in page until publication is approved. |
| 2 | Google Sign-In, a "waiting for approval" page, a session-expired notice, and return to the requested page after login. | 0020: Cloudflare Access with Google; Care Map's own approved accounts. | Kept (ADR-0020; Product Owner, 2026-12-09): a page for a missing or unapproved account that says to contact the District Health Office, with no request button; a session-expired notice; and return to the requested page after sign-in. |
| 3 | Map view with pins coloured by ADL group, auto-fit to the filtered people, a popup card per pin. | 0027: colour is never the only signal. 0031: basemap separate from sensitive layers; provider not chosen. | Kept, changed (Product Owner, 2026-12-09): the map is the companion view of every list (unit list, Flood, PM2.5), with the same data and shared selection. |
| 4 | Subdistrict and district boundary overlay, with click-to-filter. | 0031: boundary data self-hosted. 0032: boundary from deployment configuration. | Kept, changed (Product Owner, 2026-12-09): subdistrict boundaries are a reference layer only; the subdistrict filter lives in the list's filters, not in a map click. |
| 5 | Sidebar list of cards, with two-way selection between card and pin. | 0013: batch queries, pagination. | Kept, changed (Product Owner, 2026-12-09): one list, shown as cards on a phone. |
| 6 | Sortable table view on desktop with an expandable detail row. | 0022: no Person Identifier in lists. | Kept, changed (Product Owner, 2026-12-09): the same list as a sortable table on a desktop. A row opens the person page; rows do not expand. |
| 7 | Card and detail content: name, age, ADL, flood risk, oxygen, address, unit, caregiver, health volunteer, evacuation place, phone numbers. | 0003, 0005, 0006, 0009 (field-level access), 0023. | Changed (Product Owner, 2026-12-09): a unit-list row shows name, age, village and subdistrict, `Dependency Level`, `Medical Device Dependency`, an incomplete flag and a review-due flag. Phone numbers, caregiver, health volunteer and evacuation place are on the person page; a Flood Event list also shows caregiver and contact. |
| 8 | "Open in Google Maps" links for home and evacuation coordinates. | 0031: External Navigation disabled by default; needs approval, permission, confirmation and audit. | Not in V1 until `External Navigation` is approved (ADR-0031; Product Owner, 2026-12-09). The person page and the Flood list show coordinates as readable text, and the system sends nothing anywhere. |
| 9 | Search and filters (name or ID, ADL, subdistrict, unit, flood risk, no caregiver, uses oxygen), shareable by URL. | 0022: Identifier Search is exact-match and permissioned. 0029: nothing linkable to a person in a URL. | Kept, changed (Product Owner, 2026-12-09): name search; filters for subdistrict and village, unit (District Health Office), Dependency Level including `Not Assessed`, Medical Device Dependency, no caregiver, incomplete, and review due. The legacy flood-risk filter gives way to Flood module states. `Identifier Search` is a separate, exact-match, permissioned field. Filters may be kept in the URL; a name or identifier query never is. |
| 10 | Stats bar following the current filter: active people, oxygen users, high-risk count. | 0002, 0005: a missing assessment is never counted as a result. | Kept, changed (Product Owner, 2026-12-09): people, people with a Medical Device Dependency, `Not Assessed` and incomplete, following the filter. Not Assessed is always shown separately. The legacy high-risk count is dropped until criteria are approved (OI-25). |
| 11 | Emergency mode: a centre and radius chosen on the map, a prioritised list with distances, an oxygen-concentrator warning, and a downloadable evacuation list. | 0023: Flood Event, Evacuation Priority, Evacuation Status; a drawn radius is not the event. 0009: Handoff Export. | Replaced by the `Flood Event` (ADR-0023; Flood Event Response brief). No drawn radius. |
| 12 | Add a person through a form with two draggable mini-maps (home and evacuation point). | 0004: Dwelling. 0006: identity and identifiers. 0023: evacuation belongs to Flood. | Replaced by registration from the person page hub (Person Registration and Upkeep brief). |
| 13 | Edit a person in the same form, with optimistic save. | 0004: Dwelling Correction and Relocation are different operations. 0005: dependency level is not editable. | Replaced by named operations; there is no single edit form (ADR-0004, ADR-0005; Person Registration and Upkeep brief). |
| 14 | Soft delete with a "deceased or remove" choice, and an admin panel to restore hidden people. | 0008: Registration Status and Vital Status replace `hidden`; no hard delete. | Replaced by `Registration Status` and `Vital Status` (ADR-0008). No hide button and no restore panel. |
| 15 | Export the filtered list as a re-importable spreadsheet inside a password-protected ZIP. | 0009, 0022: Handoff Export, no identifiers by default. 0033: import only through an Import Profile. | Dropped as built. Replaced by the `Handoff Export`, a printable document only, with no Person Identifier (Flood Event Response brief). |
| 16 | Admin import of Excel or CSV with header validation, a diff preview and fill or replace options. | 0033: declared Import Profiles; a blank never clears; absence changes nothing. | In V1 only for `Import Profiles` approved under OI-51 before specification (Product Owner, 2026-12-09). If none is approved in time, the first V1 release has only the one-off migration (ADR-0026) and routine import follows. |
| 17 | Admin user table: approve, suspend, unlock, last login. | 0020: account management screens with audit; no self-registration. 0009: administrators have no health-data access by default. | Kept, changed (ADR-0020; Product Owner, 2026-12-09): add an approved account, assign unit and role, suspend and reactivate, see last sign-in, all audited. Unlock is dropped, as there are no passwords. Roles are a fixed set (OI-52); there is no role editor. |
| 18 | Admin editor for public-dashboard metrics and views. | 0021: ruled out. Metrics are statically declared; no custom metric or arbitrary grouping. | Ruled out as built |
| 19 | Admin "refresh data from Google Sheet" button. | 0026, 0033: no connection to the legacy sheet and no direct database editing; the need does not arise. | Not applicable |
| 20 | Mobile behaviour: map or list, stacked filters, large touch targets, collapsible panels. | 0027: mobile for field work is a requirement. 0030: online only. | Kept as a requirement (ADR-0027): every task works on a phone, as the briefs set out. |
| 21 | Loading skeletons, error banner with retry, automatic logout on an invalid session, 404 page, logout. | 0020, 0027. | Kept (Product Owner, 2026-12-09): loading skeletons, error banner with retry, session-expired notice, 404 page and sign-out. Added: a save refused because the audit event could not be written says plainly that nothing was saved (ADR-0029). |
| 22 | Thai-language interface throughout. | 0027: Thai is the primary language. | Kept (ADR-0027) |

## Not in the legacy system

Recorded so that their absence is not mistaken for something lost: a print view, an offline mode, notifications, a per-person history or timeline, entry of assessments, a role-management screen, visit logging, and photo or attachment upload. ADR-0005 already requires that staff can record an ADL assessment, which the legacy system cannot do.

**V1 decision (Product Owner, 2026-12-09):**

| Capability | V1 |
|---|---|
| Per-person history | Yes, on the person page, section by section. |
| Entry of ADL assessments | Yes (ADR-0005). |
| Print view | Only the `Handoff Export`. |
| Monitoring record | Only PM2.5's `Monitoring Record`. |
| Offline mode | No (ADR-0030). |
| Notifications | No. |
| Role-management screen | No; roles are a fixed set. |
| General visit logging | No. |
| Photo or attachment upload | No. |
