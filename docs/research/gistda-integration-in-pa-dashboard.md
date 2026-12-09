# GISTDA PM2.5 integration in PA Dashboard / Songhealth Data Center

Research note. Status: findings only. It reports what an existing codebase does; it does not recommend a design for Care Map.

- **Codebase:** `/home/thanakorn/dev/pa-dashboard` (remote `9GotStory/pa-dashboard`), read-only.
- **Reference commit:** `e7d870ebad3cd6dfcc15fc80907de12e0bcb43b8` (2026-12-07 13:44 +07:00). Read on **2026-12-08**.
- **Method:** files were read; nothing was run, built or deployed. GISTDA was not called. `.env.local` was not opened. Issues and pull requests on GitHub were not read.
- **Citations** are `path:line` relative to the repository root. **[V]** = verified, the cited lines were read. **[I]** = inferred from what was read. **[local]** = a file under `.wizard/`, which is git-ignored (`.gitignore:52`) and therefore not part of the reference commit; these are the owner's own run records.
- Thai UI text is quoted in Thai with a working translation by the author of this note.
- That this project uses GISTDA data says nothing about permission for another project. Section 9 reports what its documents say on that point.

## Summary

1. **Two separate paths, on two runtimes.** A Google Apps Script hourly trigger downloads GISTDA's *daily* CSVs for the district and its eight subdistricts into a Google Sheet; a static Next.js site shows them from a build-time JSON snapshot. Separately, the viewer's *browser* calls three GISTDA JSON endpoints for the district's latest 24-hour average, last 24 hourly values and a 3-hour forecast. Nothing hourly is stored.
2. **Endpoints.** Server side: `getPM25by1m{Amphoe|Tambon}AsCSV?dt1=<date>&id=5406`, which is undocumented and not in GISTDA's open-data list. Browser side: `getPm25byAmphoe?pv_idn=54`, `getPM25byAmphoe24hrs?ap_idn=5406`, `pred/getPM25byAmphoe?ap_idn=5406`. All are plain GET with no key and no custom header. The subdistrict *latest-value* endpoint is not used anywhere.
3. **Volume.** 2 requests per hourly round (48 a day); up to 26 in a backfill round. No retry inside a round: the next hour is the retry. The browser makes 3 requests per viewer per hour while the tab is visible.
4. **Storage.** One row per (date, area code), raw unrounded value plus the time written. Re-fetch replaces the row with the same key; rows are never deleted. Today's row is always dropped because it is provisional.
5. **Response quirks the code handles.** Timestamps are Thai time but end in `Z`. The CSV identifies subdistricts by Thai name, not code. Missing hours and missing days are simply absent. The first daily value of a day just ended is computed from 23 hours and changes about 01:40.
6. **Failure handling.** A failed or malformed live read *hides* the latest-value block with no message. A missing day is a gap, never zero. There is **no staleness check**: neither path compares the data's time with the clock, and a literal `0` passes every validator and would be shown as the best level.
7. **Domain rules.** Five levels at ≤15, ≤25, ≤37.5, ≤75, >75 µg/m³, applied only to the 24-hour average and the daily value, after rounding to one decimal with `toFixed(1)`. "Over standard" means above 37.5. No alerts and no episode logic beyond a "longest run of days over" statistic.
8. **Permission.** The documents record that GISTDA's catalogue states no licence, and that a planned e-mail notifying GISTDA of the use was dropped and never sent. No statement of terms of use, permission or required attribution wording exists in the repository.

---

## 1. Platform context

- **Stack.** Next.js 16 static export (`next.config.ts:6` `output: "export"`; `package.json:38`) hosted on Cloudflare Pages; data in a Google Sheets spreadsheet called "PA-Data" behind a Google Apps Script (GAS) web app in `src/scripts/` (`README.md:8`; `GLOSSARY.md:12-13`; `SPEC.md:159-166`). [V]
- **Where PM2.5 code runs.**
  - *Collection:* `src/scripts/dc-pm25.js`, in GAS, started by a time trigger (`dc-pm25.js:392`). [V]
  - *Snapshot:* `src/scripts/build-snapshot.mjs`, Node, as the `prebuild` step (`package.json:7`); it asks GAS, not GISTDA (`build-snapshot.mjs:564`; `SPEC.md:321`). [V]
  - *Latest value:* `src/lib/dc/pm25-live.ts` called by `src/components/dc/pm25/Pm25Latest.tsx`, in the viewer's browser (`pm25-live.ts:1-5`). [V]
- **Where data is stored.** Sheet `pm25_daily` (`dc-pm25.js:11`); cursor and markers in GAS Script Properties (`dc-pm25.js:18-29`); published copy `public/data/pm25.json`, which is git-ignored and rebuilt on every build (`SPEC.md:311,314`). [V]
- **How new data reaches the site.** GAS calls a Cloudflare Deploy Hook, which rebuilds the whole static site (`dc-rebuild.js:28-66`; `SPEC.md:331-333`). Rebuilds are capped at 5 a day (`dc-rebuild.js:12`). [V]
- The decision record is `docs/adr/0020-gistda-pm25-hourly-gas-fetch-and-live-browser-read.md`, accepted 3 December 2026, amended 6 December 2026 (`0020…md:3`). [V]

## 2. GISTDA endpoints used

Base URL `https://pm25.gistda.or.th/rest/` (`dc-pm25.js:36`; `pm25-live.ts:10`). [V]

| Need | Endpoint | Caller | Source |
| --- | --- | --- | --- |
| Daily value, district, one month window | `getPM25by1mAmphoeAsCSV?dt1={YYYY-MM-DD}&id=5406` | GAS trigger | `dc-pm25.js:184` [V] |
| Daily value, all 8 subdistricts, same window | `getPM25by1mTambonAsCSV?dt1={YYYY-MM-DD}&id=5406` | GAS trigger | `dc-pm25.js:184` [V] |
| Latest hour and 24-hour average, every district of Phrae | `getPm25byAmphoe?pv_idn=54` | browser | `pm25-live.ts:84` [V] |
| Hourly values, last 24 hours, Song district | `getPM25byAmphoe24hrs?ap_idn=5406` | browser | `pm25-live.ts:85` [V] |
| Forecast, next 3 hours, Song district | `pred/getPM25byAmphoe?ap_idn=5406` | browser | `pm25-live.ts:86` [V] |

The CSV request as written:

```js
res = UrlFetchApp.fetch(DC_PM25_CSV_BASE + "getPM25by1m" + kind + "AsCSV?dt1=" + dt1 + "&id=" + districtCode, {
  muteHttpExceptions: true,
});
```

(`dc-pm25.js:184-186`)

- **Method, headers, auth.** GET by default; no headers, no key, no cookie handling, no user agent set, in either caller (`dc-pm25.js:184-186`; `pm25-live.ts:69` passes only an abort signal). [V] The documents say no key is needed and that responses carry `access-control-allow-origin: *` (`SCHEMA.md:1631`). [V as a statement in the document]
- **Codes.** Province `54`, district `5406`; the district code comes from the `settings` sheet on the server side (`dc-pm25.js:99`) and is a constant in the browser reader (`pm25-live.ts:12-13`). Subdistrict codes are the six-digit `tambon_master.id` (`SCHEMA.md:1631`). [V]
- **`dt1` window.** The CSV returns daily values from the same day of the previous month up to `dt1`; if the previous month lacks that day it starts on that month's last day. `dt1` = last day of a month therefore returns the whole month (`SCHEMA.md:1637`). The test fixtures show this: `dt1=2026-11-30` gives 30 Oct–30 Nov, `dt1=2026-12-02` gives 2 Nov–2 Dec (`src/scripts/test/pm25.test.js:125-127`). [V]
- **History depth.** Daily values exist from 1 January 2024 (`dc-pm25.js:45-46`; `SCHEMA.md:1644`). [V]
- **Status of the CSV endpoint.** It "ไม่อยู่ในรายการข้อมูลเปิดของ GISTDA และไม่มีเอกสาร" (is not in GISTDA's open-data list and has no documentation); it is what the site's "ดาวน์โหลดข้อมูล" (download data) page calls (`SCHEMA.md:1633`; `0020…md:12`). The three JSON endpoints are in the open-data list (`SCHEMA.md:1646`). [V]
- **Why the undocumented CSV.** The listed endpoints give only the latest hour, so a daily value would have to be caught between 00:00 and 00:59 and a missed day could not be recovered (`0020…md:14,39`). [V]
- **Not used.** `getPm25byTambon` (latest value per subdistrict) and the `…Tambon24hrs` endpoint appear nowhere in `src/`. Subdistrict data enters only through the daily CSV. [V, by search of `src/`]
- **Bot protection.** The site is behind Imperva; the owner confirmed that GAS `UrlFetchApp` can fetch both JSON and CSV from a separate Apps Script project (`0020…md:17`; `SPEC.md:185`). Nothing in the repository tests any other server runtime. [V]

## 3. Response shape as the code expects it

### 3.1 Daily CSV

- UTF-8 with a byte-order mark; first line is a header; LF line endings in the kept fixtures (`src/scripts/test/fixtures/gistda-pm25/Amphoe-2026-11-30.csv:1-4`). The parser accepts CRLF too (`dc-pm25.js:194`). [V]
- Headers, compared after trimming each name (`dc-pm25.js:38-41,198`): district `จังหวัด,อำเภอ,PM2.5,วันที่` (province, district, PM2.5, date); subdistrict `จังหวัด,อำเภอ,ตำบล,PM2.5,วันที่`. The real header has a space after each comma (fixture line 1). [V]
- Row examples: `แพร่,สอง,19.94474996229714,2026-10-30` (fixture line 2). Value is a long unrounded decimal in µg/m³; date is Gregorian `YYYY-MM-DD` in Thai time (`SCHEMA.md:1641`). [V]
- **Subdistricts are identified by Thai name only.** The code maps name to code through the `tambon_master` sheet and rejects the whole file on an unknown name (`dc-pm25.js:104-107,216-220`). [V]
- **Missing values:** a day GISTDA has no value for has no row at all, for example 28–29 July 2024 for district and subdistricts alike (`SCHEMA.md:1644`). [V as a statement in the document]
- Parsing, quoted (`dc-pm25.js:207-214`):

```js
const fields = dcPm25Fields(lines[i]);          // split(",") then trim each
const date = fields[fields.length - 1];
const raw = fields[fields.length - 2];
const pm25 = Number(raw);
...
if (fields.length !== header.length || fields[0] !== DC_PM25_PROVINCE_NAME || fields[1] !== DC_PM25_DISTRICT_NAME)
  return malformed;
if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || raw === "" || !isFinite(pm25) || pm25 < 0) return malformed;
```

- The split is a plain `split(",")` with no quote handling (`dc-pm25.js:243-247`). [V] A quoted field containing a comma would be rejected by the field-count check. [I]
- **What the daily value is.** For a finished day it equals the continuous 24-hour average at 23:00 of that day, checked against 2 December 2026 only (`0020…md:13`; `SCHEMA.md:1642`). The row for the current day is provisional and changes during the day. Finished days can still change when GISTDA revises data (`SCHEMA.md:1642`). [V as statements in the documents]

### 3.2 Latest-value JSON

Captured response kept as a fixture (`src/lib/dc/fixtures/pm25-live-20261205.ts:9-11`), shortened:

```json
{"status":200,"errMsg":"","data":[{"ap_tn":"สอง","ap_en":"Song","ap_idn":5406,
  "pm25":26.189751417292,"dt":"2026-12-05T14:00:00.000Z","pm25Avg24hr":28.006623694609544}, ...]}
{"status":200,"errMsg":"","graphHistory24hrs":[[20.310513655206428,"2026-12-04T15:00:00.000Z"], ...]}
{"status":200,"errMsg":"","graphPredictByHrs":[[28.93975492068717,"2026-12-05T15:00:00.000Z"], ...],
  "graphMetadata":["pm25","dt"],"datetimeThai":{...},"datetimeEng":{...},"pm25":[26.189751417292,"2026-12-05T14:00:00.000Z"]}
```

| Field | Meaning in the code | Source |
| --- | --- | --- |
| `status` (body) | must be `200`, checked in addition to the HTTP status | `pm25-live.ts:70-72` [V] |
| `data[].ap_idn` | district code as a **number**; the row with `5406` is picked | `pm25-live.ts:93` [V] |
| `pm25` | value of the latest hour, µg/m³ | `pm25-live.ts:97` [V] |
| `pm25Avg24hr` | 24-hour average as GISTDA computes it | `pm25-live.ts:96` [V] |
| `dt` | hour of the value | `pm25-live.ts:95` [V] |
| `graphHistory24hrs` | array of `[value, time]` pairs | `pm25-live.ts:45-51,99` [V] |
| `graphPredictByHrs` | array of `[value, time]` pairs, 3 hours | `pm25-live.ts:110` [V] |

- **Time zone trap.** `dt` is Thai local time but is written with a trailing `Z`. The reader never parses it as UTC; it cuts the string with a regular expression and does hour arithmetic on the cut text (`pm25-live.ts:26-36`; `SCHEMA.md:1655`):

```ts
const at = typeof dt === "string" ? /^(\d{4}-\d{2}-\d{2}T\d{2}:00):00\.000Z$/.exec(dt)?.[1] : undefined;
```

  A time not on the hour, in another format, or on a day that does not exist is treated as malformed (`pm25-live.ts:34`). [V]
- **Missing hours** are absent from `graphHistory24hrs`; captured responses had 20 or 21 of 24 pairs (`fixtures/pm25-live-20261205.ts:5-6`; `fixtures/pm25-live-20261203.ts:6-7`). The reader builds 24 fixed slots ending at `dt` and puts `null` where no pair matches (`pm25-live.ts:106-109`). [V]
- **Value check:** a finite number not below 0, else the whole read is rejected (`pm25-live.ts:39-42`). A string, `null` or negative value rejects the read (`src/lib/dc/pm25-live.test.ts:196-199`). [V]
- **How many hours stand behind `pm25Avg24hr` is not exposed and not checked.** [V, by absence in `pm25-live.ts`]

## 4. Scheduling and volume

- **Trigger.** `ScriptApp.newTrigger("syncPm25").timeBased().everyHours(1)` (`dc-pm25.js:392`), separate from the project's daily HDC sync trigger (`pm25.test.js:36-39`). In production it ran at minute 59 of each hour (`SCHEMA.md:1677`). [V]
- **Each round** (`dc-pm25.js:95-149`): [V]
  1. Take the script lock with a 10-second wait; if another execution holds it, skip the round silently (`dc-pm25.js:72-82`).
  2. **Month fill (backfill).** From January 2024, request each finished month once with `dt1` = its last day, oldest first, at most 12 months per round; a Script Property `pm25_filled_through` remembers the last month done; a failing month stops the fill for that round (`dc-pm25.js:112-121`).
  3. **Refresh.** One request pair with `dt1` = today (`dc-pm25.js:122`), which re-reads the last 28–31 finished days (`SCHEMA.md:1665`).
  4. Validate, write, log, and possibly ask for a rebuild.
- **Requests per round.** 2 in a normal round; at most 24 + 2 = 26 in a backfill round (`dc-pm25.js:47-48`; `pm25.test.js:389`). About 48 a day in steady state (`SCHEMA.md:1680`). The full 35-month history filled in three rounds (`pm25.test.js:373-388`). [V]
- **Batching.** Requests are sequential, district then subdistrict for each `dt1`; the subdistrict CSV is not requested when the district CSV failed (`dc-pm25.js:160-161`). [V]
- **Retries and backoff.** None inside a round: one `UrlFetchApp.fetch` per file in a `try/catch` (`dc-pm25.js:183-190`). The next hourly round repeats the refresh, and an unfinished month is asked again because the cursor does not move (`dc-pm25.js:118-119,126`). No request timeout is set. [V]
- **Time budget or quota guard for GISTDA calls.** None in `dc-pm25.js` beyond the 12-month cap. [V] The "4-minute" limit seen in the repository belongs to the HDC sync, not PM2.5: `syncAllData` stops starting new units after 4 minutes because a round was once cut off at 360.6 s (`src/scripts/รหัส.js:570-575`). `src/scripts/dc-budget.mjs` is a JavaScript bundle-size check (`dc-budget.mjs:1-7`), unrelated to request quotas. [V]
- **Quotas the design was sized against.** Apps Script for a Gmail account: 20,000 URL fetches a day, 90 minutes of trigger runtime a day, 6 minutes per execution (`0020…md:19`). [V as a statement in the document]
- **Observed run times.** Backfill rounds 46.6 s, 95.9 s, 53.1 s; normal rounds 6.6–19.4 s, the longest being the round that also asks for the rebuild (`.wizard/393/393-record.md`, `.wizard/408/408-record.md`). These are wall-clock times in GAS including Sheets reads and writes. [local]
- **Rebuild request.** Once a day, in the first round that starts at or after 04:30 Thai time and finds yesterday's district row in the sheet (`dc-pm25.js:23-27,131-148`). The marker is set even when the rebuild fails, so it is not retried every hour (`dc-pm25.js:139-141`). [V]
- **Browser side.** Three requests in parallel under one 10-second deadline (`pm25-live.ts:15,78-91`); on page open, every 60 minutes while the tab is visible, and at once on return to a tab whose last read is older than 60 minutes (`Pm25Latest.tsx:12,41-52`). The project's risk table states the consequence: every viewer sends GISTDA 3 requests per hour and GISTDA sees the viewer's IP address (`SPEC.md:1002`). [V]

## 5. Storage model

**Sheet `pm25_daily`** (`dc-pm25.js:11-15`; `SCHEMA.md:190-195`): [V]

| Column | Type | Content |
| --- | --- | --- |
| `date` | text `YYYY-MM-DD` | Thai calendar day, Gregorian year, as in the CSV |
| `area_code` | text | `5406` for the district, or a six-digit subdistrict code |
| `pm25` | number | µg/m³ exactly as GISTDA gave it, not rounded |
| `fetched_at` | text, ISO UTC | when this row was last written (`dc-pm25.js:291`) |

- **Idempotency key:** (`date`, `area_code`). In memory the key is `date + "|" + area_code`, and within a round a later request overwrites an earlier one (`dc-pm25.js:109-110,167-169`). On write, an existing key is updated and a new key inserted (`dc-pm25.js:293-311`). A duplicate key inside one CSV rejects that CSV (`dc-pm25.js:223-224`). [V]
- **Pair atomicity.** The district CSV and the subdistrict CSV of the same `dt1` must both pass every check or neither is written; other pairs in the same round are still written (`dc-pm25.js:159-171`; `SCHEMA.md:1666`). [V]
- **Completeness check.** Every date in the subdistrict CSV must have all subdistricts of the district, else the pair is rejected (`dc-pm25.js:228-238`). [V]
- **Today is never stored.** Keys with a date not before today (Thai date at the start of the round) are dropped before writing (`dc-pm25.js:97,267-269`). [V]
- **Late corrections.** Because each round re-reads about 31 days, values revised by GISTDA inside that window replace the stored ones; older rows are not touched again (`SCHEMA.md:1665,1672`). The report page tells users so (section 7). [V]
- **Retention.** No pruning. Rows absent from a response stay (`SCHEMA.md:1672`); `dc-pm25.js` contains no delete. About 3,285 rows a year: 9 areas × 365 days (`SCHEMA.md:188`). [V]
- **Order.** The sheet is kept sorted by date then area code, and only the span from the first changed row to the end is rewritten in one call (`dc-pm25.js:313-332`). This is a spreadsheet concern. [V]
- **Cursor safety.** `pm25_filled_through` is advanced only after the write succeeds (`dc-pm25.js:124-126`), so a write that throws leaves the month to be filled again (`pm25.test.js:658-670`). An empty CSV for a finished month counts as a failure, because a month once passed is never asked again (`dc-pm25.js:201`; `SCHEMA.md:1671`). [V]
- **Serving to the build.** `GET ?action=pm25` returns `{ rows: [{date, area_code, pm25}], fetched_at }`, where `fetched_at` is the latest in the sheet (`dc-pm25.js:411-422`). A blank or non-numeric `pm25` cell is left out of its row "so the prebuild fails loudly instead of showing 0" (`dc-pm25.js:403-405,416`). [V]
- **Snapshot `pm25.json`** (`build-snapshot.mjs:536-560`; `src/lib/dc/types.ts:410-414`): [V]

```ts
export interface Pm25Snapshot {
  first: string; // the first day with a row
  last: string;  // the last day with a row (ข้อมูลถึง)
  areas: Record<string, (number | null)[]>; // item i = first + i days · rounded · null = no value
}
```

  - One array per area from `first` to `last`; a day without a row is `null`; every known area gets a key even with no rows (`build-snapshot.mjs:557`).
  - Values are rounded here with `Number(row.pm25.toFixed(1))` (`build-snapshot.mjs:558`).
  - The build fails and writes nothing on a malformed row, a duplicate key or an unknown area code (`build-snapshot.mjs:512-551`); the site then keeps its previous deployment (`build-snapshot.mjs:4-6`).
  - No rows yet means no file, and the build continues (`build-snapshot.mjs:552,573-574`).
  - **`fetched_at` is not copied into the snapshot** "เพราะไม่มีหน้าใดอ่าน" (because no page reads it) (`SCHEMA.md:930`).
  - Size about 15 KB a year against a 500 KB limit (`SCHEMA.md:934`; `build-snapshot.mjs:603`).

## 6. Freshness and failure handling

### 6.1 Collection

- Each failure is classified as one of six kinds: `http`, `header`, `tambon`, `row`, `sheet`, `rebuild` (`dc-pm25.js:51-58`). An ERROR row goes to the `system_logs` sheet only the first time per kind per day, because that sheet keeps 500 rows (`dc-pm25.js:346-352`; `รหัส.js:910-911`). [V]
- A SUCCESS row is logged only when the district's latest date moves forward (`dc-pm25.js:127-129`). A skipped round (lock busy) logs nothing (`dc-pm25.js:79-82`). [V]
- **No one is notified.** There is no status on the admin page; the administrator looks at the log sheet, the data sheet and the Apps Script executions page (`SCHEMA.md:1681`; `SPEC.md:146`). [V]
- After an outage of any length, the refresh fills the current month and the month fill covers months that ended meanwhile (`SCHEMA.md:1665`). An outage longer than the refresh window inside the current month is covered when that month ends. [V for the first sentence; I for the second]

### 6.2 What the site shows

| Situation | Behaviour | Source |
| --- | --- | --- |
| Live read fails, times out, is not JSON, body `status` ≠ 200, field missing or wrong type, no row for `5406` | `readPm25Live` returns `null`; the whole latest-value block is removed; the 30-day trend widens to fill the row. No message. | `pm25-live.ts:59-65`; `Pm25Latest.tsx:60`; `SPEC.md:478-479` [V] |
| A later hourly re-read fails | Same: the previously shown value is removed, not kept | `Pm25Latest.tsx:46,60`; `SPEC.md:479` [V] |
| First read still in flight | Invisible placeholder of the same height | `Pm25Latest.tsx:63-64` [V] |
| An hour missing from the 24-hour series | Empty slot in place; label "ไม่มีข้อมูล" (no data) | `Pm25HourChart.tsx:29`; `pm25-live.ts:124-127` [V] |
| A day with no daily value | Empty bar on the trend; hatched cell on the calendar labelled "ไม่มีข้อมูล"; excluded from every count and mean; ends a run of days over | `AirQuality.tsx:114`; `Pm25Calendar.tsx:21-22`; `pm25.ts:73-76,84-98` [V] |
| A day outside the first-to-last range | Faint cell labelled "นอกช่วงข้อมูล" (outside the data range) | `pm25.ts:218,301-308` [V] |
| Month, year or subdistrict with no day of data | "—" in tables, "ไม่มีข้อมูล" on a year tile, no line on the cumulative chart; never zero | `Pm25Tables.tsx:13-20`; `pm25.ts:285-287`; `SPEC.md:749-752` [V] |
| No PM2.5 rows at all | No air-quality section on the home page; report page shows "ยังไม่มีข้อมูล PM2.5" (no PM2.5 data yet) | `src/app/(dc)/page.tsx:130`; `src/app/(dc)/reports/pm25/page.tsx:37-41` [V] |
| `pm25.json` fails to load in the browser | "โหลดข้อมูลรายงานไม่สำเร็จ" (report data failed to load) with a retry button | `src/components/dc/report/ReportLoader.tsx:51-54` [V] |

The stated rule for the live block: "ไม่แสดงข้อความผิดพลาดและไม่ค้างค่าเก่าที่ดูเหมือนค่าปัจจุบัน" (no error message, and no old value left looking like the current one) (`SPEC.md:479`). [V]

### 6.3 "Last updated" logic

- Live block: "ณ {HH:MM} น. · {date}" (as of HH:MM, date), taken from GISTDA's `dt` (`Pm25Latest.tsx:70`). [V]
- Report: "ข้อมูลถึง {date}" (data up to), which is the snapshot's `last` day (`reports/pm25/page.tsx:34,58`). The CSV download carries the same line (`src/lib/dc/pm25-csv.ts:26`). [V]
- Home trend: heading "30 วันล่าสุด" (latest 30 days) followed by the date span, where the 30 days end on the snapshot's `last`, not on the current date (`AirQuality.tsx:27,41-43`; `pm25.ts:256-264`). [V]

### 6.4 Points where missing or old data is not marked

Each is a fact about the code, listed because Care Map's rule differs.

1. **No age check on the live value.** `pm25-live.ts` never compares `dt` with the clock; a well-formed response with an old `dt` is shown with its level colour and "over / not over" wording, the only cue being the printed time (`pm25-live.ts:76-112`; `Pm25Latest.tsx:67-83`). [V, by absence]
2. **No age check on the snapshot.** If collection stops, the trend still reads "30 วันล่าสุด" and the report opens normally; only the printed dates show the gap (`pm25.ts:256-270`; `AirQuality.tsx:41-43`). [V, by absence]
3. **Hidden is the only failure state.** A viewer cannot tell "GISTDA unavailable" from "this site has no live reading"; there is no Stale or Unavailable label (`SPEC.md:478-479`). [V]
4. **Zero passes as a reading.** All three validators reject only values below 0: `pm25 < 0` (`dc-pm25.js:214`), `v < 0` (`pm25-live.ts:40`), `pm25 < 0` (`build-snapshot.mjs:524`). A literal `0` would be stored and shown as level 1 "ดีมาก" (very good) (`pm25-level.ts:14,31-34`). [V] Whether GISTDA ever sends 0 for a missing value is not known from this repository; its files show missing values only as absent rows or pairs. [I]
5. **The first daily value of a finished day comes from 23 hours.** It is written to the sheet at about 00:59; publication waits until 04:30 for the 24-hour value (`dc-pm25.js:23-27`; `SCHEMA.md:1643`). A rebuild requested by anything else after the 00:59 round and before the first round that follows GISTDA's correction (01:59 on the night measured) would publish the 23-hour value. [V for the rule; I for the last sentence]
6. **A partial 24-hour average is not marked.** `pm25Avg24hr` is shown as given, with no count of hours behind it (section 3.2). [V, by absence]
7. **A brief stale display on tab return.** When a hidden tab becomes visible after more than 60 minutes, the old value stays on screen until the new read answers or fails, up to 10 seconds (`Pm25Latest.tsx:41-50`; `pm25-live.ts:15`). [I]
8. The `?? 0` fallbacks in the charts only set the axis height and are not drawn (`AirQuality.tsx:83`; `Pm25HourChart.tsx:21,40`). [V]

## 7. Domain rules encoded

**Levels** (`src/lib/dc/pm25-level.ts:10-19`): [V]

```ts
export const PM25_STANDARD = 37.5;
{ level: 1, name: "ดีมาก", range: "ไม่เกิน 15", max: 15 },
{ level: 2, name: "ดี", range: "15.1–25", max: 25 },
{ level: 3, name: "ปานกลาง", range: "25.1–37.5", max: PM25_STANDARD },
{ level: 4, name: "เริ่มมีผลต่อสุขภาพ", range: "37.6–75", max: 75 },
{ level: 5, name: "มีผลต่อสุขภาพ", range: "มากกว่า 75", max: Infinity },
```

| Level | Thai name | Translation | Colour token and value |
| --- | --- | --- | --- |
| 1 | ดีมาก | very good | `dc-air-1` `#4ac3ff96` |
| 2 | ดี | good | `dc-air-2` `#90db4196` |
| 3 | ปานกลาง | moderate | `dc-air-3` `#ffd34796` |
| 4 | เริ่มมีผลต่อสุขภาพ | starting to affect health | `dc-air-4` `#ff984a96` |
| 5 | มีผลต่อสุขภาพ | affects health | `dc-air-5` `#c03a3096` |

- Colours and the `0x96` alpha were copied from GISTDA's own site script, `myapp/static/js/main.c066d88f.js`, as read on 3 December 2026 (`src/app/globals.css:139-146`; `SCHEMA.md:1696`). They are not the hex values on Air4Thai, and the names of levels 4 and 5 are shorter than the gazetted wording; compare `pm25-data-sources-and-thresholds.md` section 3.2 in this folder. The breakpoints are the same. [V for the code; I for the comparison]
- **Rounding before classification.** `Number(value.toFixed(1))`, chosen to match GISTDA's site, so 37.55 (stored as 37.5499…) gives 37.5 and is not over; `Math.round(v * 10) / 10` is forbidden because it gives 37.6 (`pm25-level.ts:21-28`; `SCHEMA.md:1685`). Level, "over" and the displayed number all use the rounded value (`pm25-level.ts:31-44`). [V]
- **Over standard:** rounded value > 37.5, that is levels 4 and 5 (`pm25-level.ts:41-44`). The standard is cited as the Pollution Control Department's 24-hour value in use since 1 June 2023 (`SCHEMA.md:1697`). [V]
- **Averaging rule.** Levels and level colours apply only to the 24-hour average and the daily value, "ไม่ใช้กับค่าของชั่วโมงเดียว" (not to a single hour's value) (`GLOSSARY.md:114`). The hourly chart is one colour with no standard line (`Pm25HourChart.tsx:13-14,30`), and the last-hour figure is printed without a level (`Pm25Latest.tsx:84-86`). The headline number is the 24-hour average, not the latest hour; the ADR rejects the alternative because one high hour would show orange while the average is within the standard (`0020…md:47`). [V]
- **Daily value** is taken from GISTDA, never computed from hourly values (`GLOSSARY.md:113`, "avoid" column). [V]
- **Counts.** "Days over" is always written with its denominator, "X วัน จาก N วันที่มีข้อมูล" (X days of N days with data) (`AirQuality.tsx:44-46`; `GLOSSARY.md:115`). [V]
- **Episode or alert logic.** None. The only run-based figure is "เกินมาตรฐานติดต่อกันนานสุด" (longest run of consecutive days over), where a day without a value ends the run (`pm25.ts:84-98`). Alerts when the value exceeds the standard are listed as out of scope, as are AQI and Air4Thai station values (`SPEC.md:146`). [V]
- **Grouping.** Thai fiscal year, 1 October–30 September, so one dust season falls in one year (`pm25.ts:51-58`; `0020…md:44`). [V]
- **Map.** Subdistricts are deliberately not coloured by PM2.5: the eight values differed by less than 0.5 µg/m³ on the day checked and by 3 days over in fiscal year 2569 (`0020…md:45`). [V]
- **Attribution and nature-of-data text shown to users:** [V]
  - Home section: "ค่าประมาณ PM2.5 จากดาวเทียม (GISTDA) เป็นค่าประมาณของทั้งพื้นที่ ไม่ใช่ค่าจากเครื่องวัดในอำเภอ" (satellite-derived PM2.5 estimate (GISTDA); an estimate for the whole area, not a reading from an instrument in the district) (`AirQuality.tsx:34-36`).
  - Home sources line: "คุณภาพอากาศ: GISTDA" linked to `https://pm25.gistda.or.th/` (`src/app/(dc)/page.tsx:213-222`).
  - Report header: "ค่าประมาณ PM2.5 จากดาวเทียม (GISTDA) · ข้อมูลถึง {date}" (`reports/pm25/page.tsx:23,34`).
  - Report "about" panel: source "ระบบติดตาม PM2.5 ของ GISTDA … วิเคราะห์จากข้อมูลดาวเทียมร่วมกับสถานีภาคพื้นดิน" (GISTDA's PM2.5 tracking system, analysed from satellite data together with ground stations); definition "PM2.5 รายวันคือค่าเฉลี่ย 24 ชั่วโมงที่จบ ณ 23:00 น. ของวันนั้นตามที่ GISTDA ให้" (the daily value is the 24-hour average ending at 23:00 of that day as GISTDA gives it); limits "ค่าของ 31 วันล่าสุดยังเปลี่ยนได้เมื่อ GISTDA ปรับข้อมูล" (values of the last 31 days can still change when GISTDA revises data) and "ค่าของวันนี้ยังไม่อยู่ในรายงาน" (today's value is not yet in the report) (`reports/pm25/page.tsx:43-75`).
  - CSV download: "แหล่งข้อมูล, GISTDA ระบบติดตาม PM2.5 https://pm25.gistda.or.th/" (`src/lib/dc/pm25-csv.ts:27`).
  - Wording rule: always "(GISTDA)" beside the value; avoid "ค่าที่วัดได้" (measured value) and "สถานีวัดฝุ่น" (dust monitoring station) for this source (`GLOSSARY.md:16,111`).
- Other labels: "ค่าเฉลี่ย 24 ชั่วโมง" (24-hour average), "ชั่วโมงล่าสุด" (latest hour), "เกินมาตรฐาน / ไม่เกินมาตรฐาน" (over / not over the standard), "คาดการณ์" (forecast), "มาตรฐาน 37.5" (standard 37.5) (`Pm25Latest.tsx:68,81,85`; `Pm25HourChart.tsx:70`; `AirQuality.tsx:129`). [V]

## 8. Tests

**`src/scripts/test/pm25.test.js`** runs `dc-pm25.js` inside `node:vm` with in-memory stubs of the Apps Script services and a settable clock (`pm25.test.js:1-20,183-187`). 30 cases: 22 written out and one loop of 8. [V]

- Setup run twice creates the sheet and trigger once and clears the cursor on a new sheet (`:27`).
- `?action=pm25`: empty states, row order, cells the sheet turned into a date or number, blank and text values omitted, lock taken once, `Busy` when locked (`:71-123`).
- Refresh: writes the window, drops today's row, replaces answered dates, keeps older rows and unanswered dates, keeps order (`:189-265`).
- Eight broken-refresh cases, each expecting no row from that pair, the other pair still written and exactly one ERROR: renamed header, unknown subdistrict name, a date with 7 of 8 subdistricts, a row outside the district, a negative value, HTTP 403, HTTP 500, a connection failure (`:279-340`).
- Backfill: 12 months a round with exact request lists, a failing month stops and resumes, a month is filled whole although the refresh wrote its tail, an empty CSV for a finished month fails (`:373-445,675-696`).
- Rebuild rule: nothing before 04:30, the 04:29/04:30 boundary, first arrival after 04:30, GISTDA down at 04:59, another caller's rebuild not counted, quota used up, hook failure, hook switched off (`:461-596`).
- Lock skip, single lock per round, log de-duplication, and a sheet write that throws (`:598-670`).

**Fixtures.**

- Captured: four real GISTDA CSVs downloaded 3 December 2026, kept whole with their byte-order mark (`pm25.test.js:125-133`; `src/scripts/test/fixtures/gistda-pm25/`). [V]
- Synthetic: a generator writing a constant 20.5 per day under the real header, for the 35-month backfill (`pm25.test.js:342-354`), and string edits of the real files for the broken cases. [V]
- Live reader: one whole captured response set of 5 December 2026 14:51 and one set rebuilt from rounded prototype values of 3 December (`fixtures/pm25-live-20261205.ts:1-6`; `fixtures/pm25-live-20261203.ts:1-7`). [V]

**Related tests.** [V]

- `src/lib/dc/pm25-live.test.ts`: happy path; gaps in the right slots; `…T13:00:00.000Z` shown as 13:00 with the process time zone set to Asia/Bangkok; each endpoint answering 500 or 404, unreachable, or silent for 10 seconds; 22 malformed-response variants (`:12-13,53-211`).
- `src/lib/dc/pm25.test.ts`: level edges 15.0/15.1, 37.5/37.54/37.55/37.56, 75.0/75.05/75.1 and the report figures against reference counts in `SCHEMA.md:1715-1772`, which were recounted in a spreadsheet rather than with the code's own formula (`FEATURES.md:1587`).
- `src/scripts/test/build-snapshot.test.js:1534-1663`: snapshot shape, nulls, rounding, empty list, `Busy`, error and malformed answers, against a stub HTTP server.
- `src/scripts/dc-check.mjs:643-680`: a Playwright check that the latest-value block shows with GISTDA answered from the fixture and is absent, with no page error, with GISTDA blocked. CI runs it (`.github/workflows/ci.yml:70`), so CI never depends on GISTDA.

**Gaps**, found by reading the test list and searching the test files. [I]

- No test of an old `dt` or an old snapshot, because no staleness rule exists.
- No test of a value of exactly 0.
- CSV parser: no case for CRLF line endings, an empty or non-numeric value, a bad date format, a duplicate (date, area) row, or a file without a byte-order mark. The code has branches for all of these (`dc-pm25.js:193-194,214,223`).
- No case for an HTTP 200 response whose body is an HTML challenge page on the CSV path. It would fail the header check. The JSON path has this case (`pm25-live.test.ts:186`).
- Nothing exercises the real GISTDA service, real Apps Script or a real spreadsheet (`CODING_STANDARDS.md:77`, "ไม่จับ GAS จริง"); those were checked by hand once, in tickets F102 and F107 (`FEATURES.md:1637-1656,1751-1762`).

## 9. Documentation

| Document | What it says about PM2.5 and GISTDA | Source |
| --- | --- | --- |
| ADR-0020 | Context as checked on 3 December 2026, the decision, rejected alternatives, consequences | `docs/adr/0020-…md:6-64` [V] |
| `SPEC.md` | Scope and non-goals; system diagram; snapshot and rebuild rules; home section and report contracts; risks; decision D19 | `SPEC.md:135-146`, `150-185`, `311-333`, `470-487`, `719-778`, `1000-1002`, `1029` [V] |
| `SCHEMA.md` | Sheet; GAS actions; snapshot file; endpoints and observed behaviour; the collection algorithm in nine steps; levels and rounding; calculations; reference figures | `SCHEMA.md:186-199`, `316`, `391-401`, `928-935`, `1625-1772` [V] |
| `FEATURES.md` | Tickets F100–F107 with acceptance criteria; a retrospective note | `FEATURES.md:1582-1762`, `16` [V] |
| `GLOSSARY.md` | "GISTDA" and an air-quality vocabulary of seven terms with words to avoid | `GLOSSARY.md:16,107-117` [V] |
| `CODING_STANDARDS.md` | Only `pm25-live.ts` may fetch from another site; it takes `fetch` as a parameter, has a timeout and returns null on every error; the section using it must disappear quietly. Statements about how an outside system behaves must carry a source. | `CODING_STANDARDS.md:59,104` [V] |
| `README.md`, `CLAUDE.md` | One line each: PM2.5 is GISTDA's satellite estimate; the prototype folder is a look reference only | `README.md:8`; `CLAUDE.md:98` [V] |

**Terms of use, licence, attribution, permission.** [V]

- The only statement on terms is in ADR-0020: GISTDA lists the dataset on `opendata.gistda.or.th` as "ข้อมูลสาธารณะ" (public data), access condition "ไม่มี" (none), "ไม่ระบุสัญญาอนุญาต" (licence not specified) (`0020…md:11`).
- The daily CSV endpoint is recorded as outside that list and undocumented, and as a risk: GISTDA "เปลี่ยนหรือปิด endpoint ได้โดยไม่แจ้ง" (can change or close the endpoint without notice) (`SPEC.md:1000`; `0020…md:53`).
- **A notification to GISTDA was planned and then dropped.** Ticket F102 step 7 was to send an e-mail notifying use of the data to `InnoTech@gistda.or.th`, the contact on the dataset page; the record reads "ผู้ดูแลตัดข้อนี้ออกเมื่อ 3 ธ.ค. 2569 ไม่ได้ส่ง" (the administrator removed this step on 3 December 2026; not sent) (`FEATURES.md:1646,1656`; `0020…md:53`). The risk table still lists that e-mail as a mitigation (`SPEC.md:1000`), which no longer matches.
- **No other statement exists.** A search of `SPEC.md`, `SCHEMA.md`, `FEATURES.md`, `GLOSSARY.md`, `CODING_STANDARDS.md`, `CLAUDE.md`, `README.md`, ADR-0020, the prototype notes and `docs/agents/*.md` for licence, terms, permission, copyright and rate limit (Thai and English) found only the lines above. There is no record of permission from GISTDA, of any reply from GISTDA, of a rate limit, or of attribution wording required by GISTDA. The "(GISTDA)" label is the project's own rule (`GLOSSARY.md:111`).
- The privacy consequence of the browser calls is accepted in the risk table on the ground that the endpoints are in the open-data list, need no key, and receive nothing about the viewer but the request (`SPEC.md:1002`).

## 10. Problems visible in the history

The feature is five days old at the reference commit. `git log` on the PM2.5 paths shows nine commits, 3–7 December 2026: `067c793`, `d7f9013`, `932f0ba`, `589782d`, `7ee3283`, `55f0d2d`, `b3f6cfa`, `e6e3d3a`, `893af41`. Merges are squashed, so review fixes appear only in commit bodies. There is no revert and no change of endpoint or parser: `dc-pm25.js` has two commits and `pm25-live.ts` one. [V]

1. **A provisional value was published (the one behavioural fix).** GISTDA first gave the daily value of 3 December at about 00:02–00:11 from 23 hours (23.672), then replaced it with the 24-hour value (24.307) between 01:32 and 01:42. The 00:59 round requested the rebuild, so the site showed 23.7 instead of 24.3 until the next rebuild at about 15:00. Commit `e6e3d3a` moved the rebuild to the first round from 04:30 (`SCHEMA.md:1643`; `0020…md:27`; commit body of `e6e3d3a`). Measured on one night only. [V]
2. **Cost of deciding late.** The measurement existed on 4 December but the rule was changed on 6 December, after four more tickets, which forced a second GAS deployment (`FEATURES.md:16`). [V]
3. **A failed round skipped the rebuild.** In the same change, a round from 04:30 in which GISTDA failed returned before the rebuild step, although the sheet already held yesterday's value; fixed so that the rule reads the sheet, not the round's answer (commit body of `e6e3d3a`; `dc-pm25.js:261-264`; `pm25.test.js:513-528`). [V]
4. **An empty month would have been marked done for good.** Review of the first version found that a month-fill CSV with a header and no rows advanced the cursor permanently; it now fails as a malformed row (commit body of `d7f9013`; `dc-pm25.js:201`). [V]
5. **Duplicate error rows** for a failed deploy hook, and an empty hook URL treated as an error; both fixed in review (commit body of `d7f9013`; `dc-pm25.js:142-147`). [V]
6. **A Buddhist-era year in a query returned an empty file.** The workstation's locale made `date +%F` print `2569-…`; that year "went into a GISTDA query and came back as an empty file", and the same bug made a deployment check fail after a three-hour wait (`docs/agents/gas-deploy.md:57`). This was in operator tooling, not in `dc-pm25.js`. [V] It shows that the CSV endpoint answers an out-of-range date with an empty result, not an error. [I]
7. **A source file was lost.** GISTDA's site script, used to cite the colours and rounding, was left in a scratchpad and had to be downloaded again (`docs/agents/domain.md:39`). [V]
8. **A rounding trap in hand-made expected values.** Cutting GISTDA's raw values at 4 decimals in a spreadsheet turned 23.15002 into a tie that rounds differently; they are cut at 5 (`docs/agents/page-checks.md:115`). [V]
9. **One transient fetch failure in production.** 7 December 02:59, district CSV: `UrlFetchApp` raised "ที่อยู่ไม่สามารถใช้ได้" (address unavailable); the rounds at 03:59 and 04:59 succeeded (`.wizard/408/408-record.md`). [local]
10. **Latest-hour publication time is not constant.** At 18:00 the latest `dt` was still 16:00, while ADR-0020 had seen the 13:00 value at 13:58 (`.wizard/398/398-record-post.md`). A 10-minute poll log shows `dt` staying at 21:00 from 21:41 until after 23:01 (`.wizard/pm25/publish-time-2026-12-03.log`). [local]
11. **Missing hours may be back-filled.** In the same log the count of hours behind the day's running value jumps from 18 to 22 at 21:41. The log's columns are not documented and the script that wrote it was not read. [local, I]
12. Production otherwise ran as designed over the days recorded: history complete in 2 h 55 min after setup (9 areas × 1,065 days, only 28–29 July 2024 missing), three spot values equal to hand-downloaded CSVs within 1e-9, every execution completed (`.wizard/393/393-record.md`). [local]

## 11. Portability assessment (facts only)

**Tied to that project's runtime** [V unless marked]

| Part | Dependency | Source |
| --- | --- | --- |
| Mutual exclusion between runs | Apps Script `LockService`, shared with unrelated sync handlers | `dc-pm25.js:72-91`; `SCHEMA.md:210` |
| Cursor, once-a-day rebuild marker, per-day error markers | `PropertiesService` script properties | `dc-pm25.js:111-112,135,349-350` |
| HTTP client | `UrlFetchApp.fetch` with `muteHttpExceptions`, synchronous, no timeout option used | `dc-pm25.js:184-190` |
| Scheduler | `ScriptApp` time trigger, hourly; exact minute not chosen by the code | `dc-pm25.js:392` |
| Thai date and time | `Utilities.formatDate(..., "Asia/Bangkok", ...)` and the script time zone | `dc-pm25.js:33,97-98`; `src/scripts/appsscript.json:2` |
| Storage | Google Sheets ranges; text-format columns so the sheet does not turn dates and codes into dates and numbers; whole-sheet read, sort and block rewrite | `dc-pm25.js:13-15,271-332,424-436` |
| Subdistrict name-to-code table | `tambon_master` sheet of the same spreadsheet | `dc-pm25.js:104-107` |
| Logging | a sheet capped at 500 rows, which is why logging is de-duplicated | `dc-pm25.js:343-352`; `รหัส.js:910-911` |
| Publication | Deploy Hook, full static rebuild, 5-a-day cap; the 04:30 rule exists because publication is a daily rebuild | `dc-rebuild.js:12,28-66`; `dc-pm25.js:23-27` |
| Live value | fetched by each viewer's browser, relying on GISTDA's CORS header; this is a consequence of the static site and the rebuild cap | `0020…md:18,37-38` |
| Sizing | Apps Script quotas | `0020…md:19` |

**Plain logic, independent of the runtime** [V]

- CSV format knowledge: byte-order mark, headers per kind, trimmed fields, value second from last, date last (`dc-pm25.js:192-214`).
- Validation set: HTTP 200; exact header; province and district names on every row; date pattern; non-empty, finite, non-negative value; no duplicate key; every date has all subdistricts; a finished month must have rows (`dc-pm25.js:190-238`).
- All-or-nothing acceptance of the district and subdistrict files for one `dt1` (`dc-pm25.js:159-171`).
- Name-to-code mapping with rejection of unknown names (`dc-pm25.js:216-220`).
- The `dt1` window semantics and the month-end trick for whole months (`SCHEMA.md:1637`); the date helpers (`dc-pm25.js:354-369`).
- Never store the current day; treat the last ~31 days as revisable; upsert by (date, area) (`dc-pm25.js:267-311`).
- Resumable backfill by month with a cursor that moves only after a successful write (`dc-pm25.js:112-126`).
- JSON field names and types, the body `status` check, the `Z`-suffixed Thai time rule and hour arithmetic without time zones, 24 fixed slots with `null` gaps (`pm25-live.ts:17-112`).
- Rounding, levels, "over standard", Thai date formatting (`pm25-level.ts:10-56`).
- Day statistics over arrays with `null` gaps: days with data, days over, maximum, mean, longest run, same span of the previous year, fiscal year (`pm25.ts:47-98,226-270`).
- Error classification by kind and "first of its kind per day" reporting, as a rule (`dc-pm25.js:51-58,346-352`).

**Facts that bear on a different target** (no recommendation)

- Requests per scheduled run: 2 in steady state, 26 at most during backfill (section 4). [V]
- One hourly schedule is used for PM2.5; the project has one other schedule, daily (`pm25.test.js:36-39`). [V]
- Rows: 9 areas × 365 days a year; a normal round rewrites about 270 rows, 9 areas × 30 days (`SCHEMA.md:188`; `pm25.test.js:653`). [V]
- Input size per normal round: two CSVs of about 32 and 250 lines (`src/scripts/test/fixtures/gistda-pm25/`). [V]
- What is **not** covered by this reference: storing hourly values; a per-subdistrict latest or 24-hour value (the browser path is district-only, and subdistricts have daily values only); any staleness state; a provider abstraction (GISTDA specifics are in constants and function bodies of `dc-pm25.js` and `pm25-live.ts`). [V, by absence]
- The server-side fetch was exercised only from Google's Apps Script infrastructure (`0020…md:17`). [V]

---

## Open points

1. **Permission and notice.** The reference project recorded "licence not specified", planned to notify GISTDA and did not. Whether Care Map contacts GISTDA, and through which address, is undecided here. The sister note `pm25-data-sources-and-thresholds.md` (section 1.3, open point 6) holds what GISTDA itself publishes.
2. **Which endpoint family.** The reference takes subdistrict data only from the undocumented daily CSV. The listed JSON endpoints give subdistrict latest and 24-hour values (sister note, section 1.3) but no history. Care Map needs per-subdistrict readings with freshness, which this reference does not show.
3. **A staleness rule has to be written from scratch.** The reference has none. Inputs it does provide: the latest hour has been seen 1 to more than 2 hours behind the clock; hours go missing and may be filled later; the first daily value of a finished day is a 23-hour figure until about 01:40 (one night measured).
4. **Zero and other sentinels.** The reference accepts 0 as a reading. How GISTDA encodes "no value" in the per-subdistrict JSON was not established by it.
5. **Meaning of `pm25Avg24hr` when hours are missing.** The reference displays it as given. The Thai standard's 75 per cent completeness rule (sister note, section 3.1, clause 6) is not applied anywhere in it.
6. **Thai time ending in `Z`.** Any implementation must decide how to store `dt`; the reference keeps it as local text and never converts it.
7. **Subdistrict identity.** CSV rows carry Thai names; JSON rows carry numeric codes for districts. Whether the subdistrict JSON carries `tb_idn` as a number was not shown by this codebase.
8. **Colours and level names.** The reference follows GISTDA's site, not the gazetted PCD wording or Air4Thai's colours. Which Care Map follows is a product decision.
9. **Hidden versus labelled failure.** The reference hides the block on failure by an explicit product decision. Care Map's stated rule is the opposite.

## Could not confirm

- **Anything about GISTDA's service today.** No request was made. Every statement about responses comes from fixtures captured on 3 and 5 December 2026 and from the project's documents.
- **GitHub issues and pull requests** (#390, #393, #398, #407, #408 and the PR discussions) were not read. The measurement of the publish time is cited by the documents as living in a comment on #398 (`0020…md:27`); the local copies under `.wizard/` were read instead and are not part of the reference commit.
- **Production state now:** whether the trigger is still running, the current row count, and errors since 7 December were not checked.
- **Whether GISTDA was contacted after 3 December 2026.** The repository says the e-mail was not sent; nothing later is recorded.
- **Whether a Cloudflare Worker can fetch these endpoints through GISTDA's bot protection.** Not tested by that project or by this note.
- **Rate limits.** None is recorded. The project's volume (48 server requests a day plus viewers' browsers) ran for four recorded days with one transient failure; that is not evidence of a limit or of its absence.
- **How GISTDA computes the daily value** and whether "24-hour average at 23:00" holds on days with missing hours: checked by the project against one day only (`0020…md:13`).
- **Whether finished days older than 31 days are ever revised by GISTDA.** The design assumes not; no evidence either way is in the repository.
- **The meaning of the columns in `publish-time-2026-12-03.log`** was inferred from their names; the script that wrote the log was not read.
- **`.env.local`** was not opened. The wizard shell scripts under `.wizard/` were not opened because they may hold a PIN or hook address; only record and log files were read, with lines matching secret-like patterns excluded.
- **Test results.** No test was run; coverage is described from the test source.

---

## Sources

All in `/home/thanakorn/dev/pa-dashboard` at commit `e7d870e`, read 2026-12-08, except those marked local.

| Area | Files |
| --- | --- |
| Collection (GAS) | `src/scripts/dc-pm25.js`, `src/scripts/dc-rebuild.js`, `src/scripts/รหัส.js` (lines 570-575, 883-915, 944-990, 1299-1306), `src/scripts/appsscript.json` |
| Snapshot | `src/scripts/build-snapshot.mjs` (lines 1-93, 505-622) |
| Live reader and rules | `src/lib/dc/pm25-live.ts`, `src/lib/dc/pm25-level.ts`, `src/lib/dc/pm25.ts`, `src/lib/dc/pm25-csv.ts`, `src/lib/dc/types.ts` (lines 405-530), `src/lib/dc/snapshot.ts` |
| UI | `src/components/dc/pm25/AirQuality.tsx`, `Pm25Latest.tsx`, `Pm25HourChart.tsx`, `Pm25LevelKey.tsx`, `Pm25Results.tsx`, parts of `Pm25Bars.tsx`, `Pm25Calendar.tsx`, `Pm25Tables.tsx`; `src/app/(dc)/reports/pm25/page.tsx`; `src/app/(dc)/page.tsx` (lines 47-64, 130, 205-226); `src/app/globals.css` (lines 139-146); `src/components/dc/report/ReportLoader.tsx` |
| Tests and fixtures | `src/scripts/test/pm25.test.js`, `src/scripts/test/fixtures/gistda-pm25/*.csv` (first lines), `src/lib/dc/pm25-live.test.ts`, `src/lib/dc/fixtures/pm25-live-20261203.ts`, `pm25-live-20261205.ts`, `pm25-20261203.ts` (headers), test names in `src/lib/dc/pm25.test.ts`, `pm25-csv.test.ts`, `src/scripts/test/build-snapshot.test.js`; `src/scripts/dc-check.mjs` (lines 1-90, 640-690); `src/scripts/dc-budget.mjs` (lines 1-30); `.github/workflows/ci.yml` (step names) |
| Documents | `docs/adr/0020-gistda-pm25-hourly-gas-fetch-and-live-browser-read.md`; `SPEC.md` §2.13, §3, §6, §9.1, §9.2, §9.4.2, §12.4, §13 risk rows, D19; `SCHEMA.md` §2.9, §3, §3.6, §3.7, §3.11, §7, §10, §12; `FEATURES.md` Track P; `GLOSSARY.md`; `CODING_STANDARDS.md` §2, §4, §5, §6; `README.md`; `CLAUDE.md`; `docs/reference/pm25-v0-2/PM25_V0_2_NOTES.md`; `docs/agents/domain.md`, `gas-deploy.md`, `page-checks.md` (PM2.5 lines) |
| History | `git log` on the paths above; commit bodies of `d7f9013`, `932f0ba`, `55f0d2d`, `b3f6cfa`, `e6e3d3a` |
| Local, untracked | `.wizard/393/393-record.md`, `.wizard/393/398-note.md`, `.wizard/398/398-record-post.md`, `.wizard/408/408-record.md`, `.wizard/pm25/publish-time-2026-12-03.log` |
