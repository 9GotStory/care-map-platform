---
status: accepted
---

# GISTDA is the single air-quality provider in V1, behind an adapter

**Set aside by ADR-0046 (2026-12-25):** Care Map's product is the Incident Map, and the air-quality provider of the PM2.5 Module is not part of it now. The decision is not reversed; what is built of it stays until OI-76 is decided.

No source is both official and local for Song district (`docs/research/pm25-data-sources-and-thresholds.md`, read 2026-12-08). The Pollution Control Department's Air4Thai is the official reference, but its only Phrae station is about 37 km away in another district and it publishes no API documentation or terms. GISTDA's satellite-derived product returns a value for each of Song's eight subdistricts through a catalogued open-data API. DustBoy has three sensors in the district but needs an approved account and limits calls. For V1 the PM2.5 `Module` uses GISTDA alone. The principle is: single provider in V1, extensible architecture by design.

Air4Thai and DustBoy are not connected in V1, to limit complexity and maintenance. Neither is used in V1, inside or outside the system, and the application does not refer to Air4Thai (Product Owner, 2026-12-08). Which source and thresholds Phrae provincial health office uses remains an open question (OI-21).

## Considered Options

- **Several sources with defined roles (GISTDA for watch, Air4Thai as official reference, DustBoy later):** Rejected for V1 as more integration and upkeep than the first version warrants.
- **Blend sources into one figure:** Rejected; nobody could say what the number is, and it would disagree with the province on the days that matter most.

## Consequences

- An air-quality data provider adapter is kept (ADR-0012) so a source can be added or replaced later. No adapter is built before it is used.
- Every `Air Quality Reading` states its source, the nature of the data, its averaging period and how current it is.
- If GISTDA fails, readings are shown as `Stale` or `Unavailable` under defined conditions, never as good air.
- A `PM2.5 Episode` is detected and proposed by the system from readings and confirmed by an authorised person. Detection only alerts staff: it enrols nobody, sends nothing to any person and grants no access.
- Approval of the external integration comes before the system connects to the real source. First the office checks GISTDA's terms of use for Care Map and the right to call its endpoints. If those allow a trial connection, a live connectivity spike confirms a Worker can reach the service, with a limited number of requests and no personal data. A successful test is not approval of the production integration. Development of the module's domain proceeds against a mock data provider meanwhile.
- GISTDA's use in the Songhealth Data Center (PA Dashboard) is studied as a technical reference (`docs/research/gistda-integration-in-pa-dashboard.md`). That use is not approval for this project.
- Numeric thresholds, and which source counts as the district's figure for reporting, are aligned with what Phrae provincial health office uses; this was not found in national sources and must be asked.

## Findings from the PA Dashboard reference

Added after the study of `pa-dashboard` at commit `e7d870e` (`docs/research/gistda-integration-in-pa-dashboard.md`). They do not change the decision above. The PA Dashboard is a technical reference only; its implementation is not copied wholesale.

- The technical spike starts from the endpoints in GISTDA's open-data list. The daily CSV endpoints the PA Dashboard's server uses are undocumented and are not in that list, and it never uses the per-subdistrict latest-value endpoint.
- Fetching is proven only from Google Apps Script. The site sits behind a protection service, and whether a Cloudflare Worker can reach it is untested.
- The reference has no stale or unavailable state: nothing compares the data's time with the clock, a failed live read hides its block silently, and a literal `0` passes every validator and would display as "ดีมาก" (very good). Care Map's rule is the opposite, so this behaviour must not be carried over.
- Other traps recorded there: timestamps are Thai time with a trailing `Z`; the first daily value of a finished day covers 23 hours until about 01:40 (measured on one night); the 24-hour average is shown with no completeness check; CSV rows identify a subdistrict by Thai name only.
- On permission, the PA Dashboard's own documents record "licence not specified", and a planned notification e-mail to GISTDA was never sent. This confirms that its use of GISTDA is not approval for Care Map.
