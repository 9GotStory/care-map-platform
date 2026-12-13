# PM2.5 data sources and official Thai thresholds for Song district, Phrae

Research note. Status: findings only. It reports what the publishing organisations say; it does not recommend a design.
All sources were read on **2026-12-08**. Source IDs in square brackets resolve to URLs in [Sources](#sources).
Thai-language quotes are followed by a working translation by the author of this note; the Thai text governs.
"Observed" marks something seen in a live response on the read date rather than stated in documentation. Each public endpoint was fetched once. No account or API key was created.

## Summary

1. **Data sources.** Three organisations publish PM2.5 readings a third-party system can fetch, and they differ in kind.
   - **Pollution Control Department (PCD), Air4Thai**: reference-grade stations. JSON endpoints answer without a key, but PCD publishes no API documentation, terms of use or rate limit; its own service manual describes data provision by written request. Values are hourly, and the headline figure is the 24-hour rolling average.
   - **GISTDA "เช็คฝุ่น"**: modelled from satellite, weather and hotspot data, calibrated to PCD stations. Listed as an open-data API (JSON, hourly, no key, licence "not specified"). The site itself says official alerts should cite Air4Thai.
   - **CMU CCDC DustBoy**: low-cost sensor network with a documented API. It needs a registered account and bearer key, requires attribution, and limits general-public accounts to 10 calls per hour and 10 stations.
   - **Ministry of Public Health (MOPH)** platforms republish PCD's provincial figure or hold health-response records; none was found to publish its own PM2.5 readings.
2. **Coverage of Song district.** Air4Thai has one station in Phrae, in Mueang Phrae, about 37 km from Song Hospital. GISTDA returns a value for each of Song's eight subdistricts. DustBoy lists three devices inside Song district (Song Hospital, Tao Pun SAO, Sa Iap health-promoting hospital).
3. **Thresholds.** The ambient standard is 37.5 µg/m³ (24-hour) and 15 µg/m³ (annual), now set by a National Environment Board announcement of 6 January 2026 that replaced the 2022 one with the same PM2.5 values. Thai AQI bands for PM2.5 are 0–15.0, 15.1–25.0, 25.1–37.5, 37.6–75.0 and 75.1 upward, on a 24-hour rolling average. PCD and MOPH name the same core risk groups: young children, pregnant women, older people, and people with heart or respiratory disease.
4. **Health-sector practice.** The MOPH operations manual (2568 edition, the newest found) and the live MOPH reporting system for the 2570 season set what provinces report: PHEOC status, counts of vulnerable people cared for by group, masks distributed by type and group, clean rooms against target, and activity on 12 measures. The reporting unit is the provincial health office. The sources mention district health offices only in passing, as a warning channel, and set no district-level report form.

---

## 1. Data sources

### 1.1 Comparison

| | PCD Air4Thai | GISTDA "เช็คฝุ่น" | CMU CCDC DustBoy | MOPH platforms |
| --- | --- | --- | --- | --- |
| What it is | Automatic monitoring stations using reference or equivalent methods | Model estimate on a grid, aggregated to province, district and subdistrict | Light-scattering sensor devices at hospitals, local government offices, schools | Dashboards and registries fed by other agencies |
| Documented public API | No documentation found; endpoints are those the official web app calls | Yes: nine API resources in GISTDA's open-data catalogue | Yes: "CMUCCDC Open API" documentation | Clean-room registry has an API page; no PM2.5 reading API found |
| Format | JSON | JSON | JSON (Excel download also offered) | HTML; clean-room API not fetched |
| Key or registration | None observed | None observed | Account, approval for most categories, bearer key | Staff login for reporting |
| Stated terms, licence, attribution | None found on the site | "License not specified"; access conditions "ไม่มี" (none); site footer reserves all rights | Written conditions: attribution required, access may be suspended without notice | None stated |
| Update and averaging | Hourly; headline PM2.5 value is the 24-hour rolling average; hourly values on a history endpoint | Hourly value plus a 24-hour average field | Hourly average; site also shows daily | Province figure, daily |
| Stated rate limit | None stated | None stated | 10 calls/hour and 10 stations per general-public account | None stated |

### 1.2 Pollution Control Department: Air4Thai

**Documentation and terms**

- The Air4Thai web app (`/webV3/`) has pages for home, map, history, reports, download, AQI information and FAQ. No API page, developer page or terms-of-use text was found in the app or its script bundles [A4T-WEB].
- The site footer links two items: "ขั้นตอนการขอข้อมูลคุณภาพอากาศและเสียง" (procedure for requesting air and noise quality data) and a service manual [A4T-WEB].
- The service manual (revision 5, in use from March 2569) describes two channels only: publication through the Air4Thai website and app, and datasets prepared case by case on written request. It does not mention an API or machine access [A4T-MANUAL].
  - "ข้อมูลคุณภาพอากาศรายชั่วโมงและรายวัน เผยแพร่ผ่านทั้งเว็บไซต์และแอปพลิเคชัน Air4Thai เพื่อให้ประชาชนสามารถเข้าถึงข้อมูลแบบเรียลไทม์" (hourly and daily air quality data is published through both the Air4Thai website and app so that the public can access it in real time).
  - Data published this way has had a preliminary check: "ข้อมูลที่ผ่านการตรวจสอบความถูกต้องเบื้องต้น". The workflow chart marks the branch to monthly and annual summaries "60 วัน" (60 days).
  - Requests from government agencies go by letter signed by the head of the agency, by post or e-mail; processing takes up to 15 working days. The private-organisation route includes a payment step and the government and education route does not. The fee schedule for requested datasets is 0.13 baht per parameter per hour, under a PCD announcement of 10 February 2564 [A4T-MANUAL].
- The manual cites the Official Information Act B.E. 2540 and PCD's 2562 regulation on official information as the governing rules. It states no licence for reuse of website data.

**Endpoints observed** (undocumented; these are the URLs the official web app or earlier app versions call)

| Endpoint | What came back | Source |
| --- | --- | --- |
| `https://air4thai.pcd.go.th/services/getNewAQI_JSON.php` | JSON, 142 KB. `{"stations":[...]}` with 182 stations (104 `GROUND`, 68 `BKK`, 10 `MOBILE`). Each has `stationID`, Thai and English name and area, `stationType`, `lat`, `long`, `forecast`, and `AQILast` with `date`, `time` and, per pollutant, `color_id`, `aqi`, `value`. | [A4T-JSON] |
| `https://air4thai.com/forweb/getAQI_JSON.php?region=<id>` | Same station shape inside `{"regionID","nameTH","nameEN","stations"}`; `region=1` returned 90 stations, 71 KB. Without `region` the web app uses it for all stations (not fetched). | [A4T-REGION], [A4T-WEB] |
| `https://air4thai.com/forweb/getHistoryData.php?stationID=69t&param=PM25&type=hr&sdate=YYYY-MM-DD&edate=YYYY-MM-DD&stime=00&etime=23` | `{"result":"OK","error":"","stations":[{"stationID","params","data":[{"DATETIMEDATA":"2026-12-07 00:00:00","PM25":21.8},...]}]}`: hourly values. | [A4T-HIST] |
| `https://air4thai.com/forweb/getStationData.php?stationID=69t` | Array of seven daily rows: `DATETIMEDATA`, `AQI`, `PM25`, `PM10`, `CO`, `O3`, `SO2`, `NO2`. | [A4T-STATION] |
| `https://air4thai.net/daily_download/PM2.5/<year>.xlsx` | Yearly spreadsheet of 24-hour averages, linked from the download page (not fetched). | [A4T-WEB] |

- Missing values are the string `"-1"` with `color_id` `"0"`. Numbers arrive as strings in the station feed and as numbers in the history feed [A4T-JSON], [A4T-HIST].
- Averaging, observed: for station 69t at 12:00 on the read date the station feed gave PM2.5 `20.5`; the mean of the 24 hourly values ending 12:00 from the history feed is 20.53, and the 12:00 hourly value was 25.6. The headline value is therefore the 24-hour rolling average, which matches the AQI rule in 3.2 [A4T-JSON], [A4T-HIST].
- Update frequency, observed: `AQILast.time` was `12:00` for most stations and `11:00` for some when fetched shortly after 12:00 local time [A4T-JSON].
- Responses from `air4thai.com/forweb/` carried `Access-Control-Allow-Origin: *`. No rate-limit or cache header was present [A4T-HIST].
- Station ID convention from the app: "bxx : ขึ้นต้นด้วย b สถานีตรวจวัดของ กทม. , xxt : ลงท้ายด้วย t สถานีตรวจวัดของ คพ." (IDs starting with b are Bangkok Metropolitan Administration stations; IDs ending in t are PCD stations) [A4T-WEB].

**Connection behaviour observed**

- `http://` redirects to `https://`. The server presented a valid certificate covering `air4thai.com`, `air4thai.net` and `air4thai.pcd.go.th` (valid 30 September to 29 December 2026) but sent an unrelated intermediate chain. Both curl and the fetch tool refused the connection ("unable to verify the first certificate"). The certificate verified against the system trust store once the issuer's published intermediates were supplied by hand, and every Air4Thai fetch in this note was made that way, with verification left on [A4T-JSON]. The National Environment Board site (`neb.onep.go.th`) needed the same treatment. Whether a Cloudflare Worker's `fetch()` accepts the chain as served was not tested.
- `www.pcd.go.th` presented a certificate that expired on 6 December 2026, so PCD's own pages for the announcements could not be loaded; the Royal Gazette and National Environment Board copies were used instead (section 3).

**What PCD says about its instruments and about other sources** [A4T-FAQ]

- "กรมควบคุมมลพิษ ใช้เครื่องมือที่ได้รับการรับรองมาตรฐานจาก U.S. EPA และได้รับการดูแลรักษาอย่างสม่ำเสมอ ... สำหรับเว็บไซต์อื่น ผู้ใช้งานควรศึกษาว่าเครื่องมือเหล่านั้นผ่านการรับรองมาตรฐานหรือไม่" (PCD uses instruments certified to U.S. EPA standards and maintains them regularly; for other websites, users should check whether the instruments are certified).
- On hourly versus 24-hour values: "สำหรับข้อมูลราย 1 ชั่วโมง มักนิยมใช้เพื่อการเฝ้าระวังระยะสั้น โดยเฉพาะผู้ที่มีความอ่อนไหวเป็นพิเศษกับมลพิษทางอากาศอาจจะมีอาการได้" (1-hour data is commonly used for short-term watch, especially as people particularly sensitive to air pollution may show symptoms).

### 1.3 GISTDA: PM2.5 "เช็คฝุ่น" (pm25.gistda.or.th)

**Documentation and terms**

- GISTDA's open-data catalogue lists the dataset "ข้อมูล PM2.5 ของระบบเช็คฝุ่น" with nine resources, each labelled API. Fields on the dataset page: data source "วิเคราะห์จากข้อมูลดาวเทียมร่วมกันข้อมูลจากสถานีภาคพื้นดิน" (analysed from satellite data together with ground-station data); format JSON; update every 1 hour; unit µg/m³; data category "ข้อมูลสาธารณะ" (public data); objective "เพื่อการให้บริการประชาชน" (for public service); licence "License not specified"; access condition "ไม่มี" (none) [GISTDA-OD]. The national portal mirrors the same entry [DATAGO-PM25].
- No API key, registration, rate limit or attribution wording is stated on the catalogue page. The calculation-method field is blank [GISTDA-OD].
- The website footer reads "Copyright © 2024 Geo-Informatics and Space Technology Development Agency (Public Organization), สงวนสิทธิ์ทุกประการ" (all rights reserved) [GISTDA-WEB].
- Method, as stated on the site: "ข้อมูล PM2.5 (เช็คฝุ่น) วิเคราะห์ด้วยเทคโนโลยีปัญญาประดิษฐ์ (AI) เป็นการบูรณาการข้อมูลจากดาวเทียม เช่น Himawari , ข้อมูลสภาพอากาศ (กรมอุตุนิยมวิทยา) รวมถึงข้อมูลแหล่งกำเนิดฝุ่น เช่น จุดความร้อน ร่วมกับการปรับเทียบข้อมูล PM 2.5 กับสถานีตรวจวัด (กรมควบคุมมลพิษ)" (the PM2.5 data is analysed with AI, integrating satellite data such as Himawari, weather data from the Thai Meteorological Department and dust-source data such as hotspots, calibrated against PCD monitoring stations) [GISTDA-WEB].
- Caveat, as stated on the site: "*ข้อมูลแจ้งเตือนอย่างเป็นทางการ โปรดอ้างอิง Air4Thai และ AirBKK" (for official alert information, please refer to Air4Thai and AirBKK) [GISTDA-WEB].

**Endpoints listed in the catalogue** [GISTDA-OD] (base `https://pm25.gistda.or.th`)

| Resource | URL pattern |
| --- | --- |
| Value at a point | `/rest/getPm25byLocation?lat=<lat>&lng=<lng>` |
| All provinces | `/rest/getPm25byProvince` |
| Districts of a province | `/rest/getPm25byAmphoe?pv_idn=<2-digit province code>` |
| Subdistricts of a district | `/rest/getPm25byTambon?ap_idn=<4-digit district code>` |
| Last 24 hours, province / district / subdistrict | `/rest/getPM25byProvince24hrs?pv_idn=`, `/rest/getPM25byAmphoe24hrs?ap_idn=`, `/rest/getPM25byTambon24hrs?tb_idn=<6-digit code>` |
| Forecast at a point / hourly by province | `/rest/pred/getPm25byLocation?lat=&lng=`, `/rest/pred/getPM25byProvince?pv_idn=` |

**Observed responses** [GISTDA-AMPHOE], [GISTDA-TAMBON], [GISTDA-24H]

- `{"status":200,"errMsg":"","data":[{"ap_tn":"สอง","ap_en":"Song","ap_idn":5406,"pm25":24.95...,"dt":"2026-12-08T12:00:00.000Z","pm25Avg24hr":23.95...}, ...],"datetimeThai":{...},"datetimeEng":{...}}`. Each response was about 1.5 KB.
- `pm25` is the latest hourly value and `pm25Avg24hr` the 24-hour average; the site labels them "ชั่วโมงล่าสุด" and "เฉลี่ย 24 ชั่วโมงต่อเนื่อง" [GISTDA-WEB].
- The `dt` field ends in `Z` but carried the same clock time as the accompanying Thai-time field ("เวลา 12:00 น."), fetched at about 12:26 Thai time. It appears to be local time labelled as UTC.
- The 24-hour history for Song district returned 22 points, not 24; the 01:00 and 09:00 hours were absent.
- Responses carried `access-control-allow-origin: *` and cookies from a bot-protection service in front of the site (`x-cdn: Imperva`). No rate-limit header was present.

### 1.4 CMU CCDC: DustBoy

**Documentation and terms** [CCDC-API]

- "CMUCCDC Open API", version 1.0, is described as "ศูนย์รวม API ข้อมูลสิ่งแวดล้อมของศูนย์ CCDC สำหรับนักพัฒนา นักวิจัย หน่วยงาน และระบบภายนอกที่ต้องการนำข้อมูลไปใช้งานต่อ" (the hub of CCDC environmental data APIs for developers, researchers, agencies and external systems that want to reuse the data).
- Access steps: register an account, confirm by e-mail, wait for approval where required, then the system shows an API key. "ทุก request ต้องส่ง key ผ่าน header Authorization: Bearer {your_api_key}" (every request must send the key in the Authorization header).
- Registration form fields: name, contact phone, e-mail (used as user name), password, organisation name, position, country, affiliation category and purpose of use. Categories that "ต้องรอแอดมินอนุมัติ" (must wait for administrator approval): students and researchers, civil-society organisations, private organisations, government agencies, and agencies with a cooperation agreement with DustBoy. Only the general-public category is not on that list.
- Conditions of use, quoted:
  - "ผู้ใช้ประชาชนทั่วไปสามารถเรียกใช้ API ได้สูงสุด 10 ครั้งต่อชั่วโมงต่อบัญชี และเลือกจุดติดตั้งได้สูงสุด 10 จุดต่อบัญชี หากมีความจำเป็นต้องใช้ API เพิ่มเติมกรุณาติดต่อศูนย์ CCDC เพื่อขออนุญาตเป็นกรณีพิเศษ" (general-public users may call the API at most 10 times per hour per account and select at most 10 installation points per account; for more, contact CCDC for special permission). No figure is given for the other categories.
  - "API นี้ให้บริการข้อมูลจากจุดติดตั้งที่อยู่ภายนอกอาคาร (Outdoor) เท่านั้น" (this API serves data from outdoor installation points only); indoor data needs case-by-case approval.
  - "ผู้ใช้ที่นำข้อมูลจาก API ไปแสดงบนแพลตฟอร์มอื่น ต้องระบุแหล่งที่มาของข้อมูล โดยใช้ข้อความ เช่น "ข้อมูลนี้ได้รับการสนับสนุนจากศูนย์ข้อมูลการเปลี่ยนแปลงสภาพภูมิอากาศ มหาวิทยาลัยเชียงใหม่ (CCDC CMU)” หรือ “ข้อมูลจากเครื่องตรวจวัดคุณภาพอากาศ DustBoy" หรือข้อความที่คล้ายกัน หรือแสดง โลโก้ DustBoy หรือ CCDC CMU" (users who display API data on another platform must state the source, with wording such as "this data is supported by the Climate Change Data Center, Chiang Mai University (CCDC CMU)" or "data from DustBoy air quality monitors", or show the DustBoy or CCDC CMU logo).
  - "หากศูนย์ CCDC ตรวจสอบพบว่าไม่มีการอ้างอิงถึงแหล่งที่มาของข้อมูลตามข้อกำหนด ศูนย์ขอสงวนสิทธิ์ในการ ระงับการเข้าถึง API โดยไม่ต้องแจ้งให้ทราบล่วงหน้า" (if CCDC finds no source attribution as required, it reserves the right to suspend API access without notice).
  - "ผู้ที่ยื่นขอ API ยินยอมให้ศูนย์ CCDC นำข้อมูลการลงทะเบียนไปใช้ในการพัฒนา/ปรับปรุง/ขยายผลโครงการ DustBoy โดยไม่มีการเผยแพร่ข้อมูลส่วนบุคคล และอนุญาตให้มีการบันทึกข้อมูลการจราจรทางคอมพิวเตอร์" (applicants consent to CCDC using registration data to develop the DustBoy project without publishing personal data, and permit logging of computer traffic data).

**Endpoints documented** [CCDC-API] (host `open-api.cmuccdc.org`; "Y" means the access table marks the function as allowed)

| Function | Path | General public | Government agency |
| --- | --- | --- | --- |
| Real-time hourly average, selected stations | `GET /api/dustboy/station` | Y | Y |
| By province | `GET /api/dustboy/province` | N | Y |
| By health region | `GET /api/dustboy/areahealth` | N | Y |
| By geographic region | `GET /api/dustboy/geography` | N | Y |
| All stations | `GET /api/dustboy/stations` | N | Y |
| Near a point, radius up to 20 km | `GET /api/dustboy/nearme/{latitude}/{longitude}/{distance}` | N | Y |
| Hourly, last 30 days, one station | `GET /api/dustboy/data30day/{id}` | N | Y |
| Hourly, last 1 year / 5 years | `GET /api/dustboy/data1year/{id}`, `/data5year/{id}` | N | Y |
| Whole archive by month | `GET /api/dustboy/database/{yyyy}{mm}` | N | N |

- All functions are described as "ค่าฝุ่นเฉลี่ยรายชั่วโมง" (hourly average dust values). The station page on the public site shows hourly and daily PM2.5 and applies Thai AQI bands on a 24-hour continuous average [CCDC-SONG].
- The documentation shows no response schema for the DustBoy endpoints without logging in.

**Observed without a key**

- `https://www.cmuccdc.org/api/ccdc/stations`, an older URL not in the current documentation, returned JSON (1.3 MB, 2,313 records) with `dustboy_id`, `dustboy_uri`, `dustboy_alias`, Thai and English names, `dustboy_lat`, `dustboy_lng`, `dustboy_status`, `dustboy_pv`, `dustboy_version`. The same records carry contact fields (`db_co`, `db_mobile`, `db_email`, `db_addr`); a contact name was filled in 1,472 records and a phone number in 1,442 [CCDC-STATIONS]. Those fields were not copied into this note.
- `https://www.cmuccdc.org/api/ccdc/value/<id>` returned `{"error":"Access denied"}` with HTTP 200 for both Song district IDs tried [CCDC-VALUE].
- The main site's "Dustboy API" menu link (`www.cmuccdc.org/open-api`) redirected to the home page; the documentation is at `open-api.cmuccdc.org` [CCDC-HOME], [CCDC-API].

### 1.5 Ministry of Public Health and Department of Health platforms

- **MOPH "ระบบรายงานข้อมูล PM2.5 และการตอบโต้ภาวะฉุกเฉิน"** (pm25.moph.go.th), run by the Public Health Emergency Division. Its public dashboard shows a PM2.5 figure per province marked "ข้อมูลจาก กรมควบคุมมลพิษ" (data from PCD), in bands 0–15, 16–25, 26–37, 38–75 and above 75; Phrae showed 20.0. No district-level PM2.5 appears. No API, download of readings or terms were found; the footer says "Copyright © 2026 — All rights reserved". Staff sign in with Health ID / Provider ID or MyMoPH [MOPH-DASH], [MOPH-LOGIN]. Its reporting content is covered in section 4.
- **Department of Health clean-room platform** (podfoon.anamai.moph.go.th): a registry of ห้องปลอดฝุ่น, searchable by health region, province, district and subdistrict. It has an "Open API" page listing `GET /api/cleanroom`, `/api/cleanroom/type`, `/api/cleanroom/type/{type_id}`, `/api/cleanroom/province`, `/api/cleanroom/province/{province_id}` and `/api/cleanroom/roomlists` (optional `filter_start`, `filter_end`; the page warns the unfiltered list is about 26 MB). These return clean-room records, not PM2.5 readings. No key, terms or rate limit are stated [DOH-PODFOON], [DOH-PODFOON-API].
- **Department of Health 4Health** (4health.anamai.moph.go.th): described in the MOPH manual as an online survey of symptoms and self-protection behaviour, reached through LINE `@4Health` and the website [MOPH-MANUAL68 §3.2]. The site could not be loaded (certificate-chain error), so nothing was read from it directly.
- **Health Data Center (HDC)**: the manual names HDC as the source for illness surveillance and for finding risk groups, with the report under "กลุ่มรายงานมาตรฐาน → สถานะสุขภาพ → การป่วยด้วยโรคจากมลพิษอากาศ" (standard reports → health status → illness from air pollution) [MOPH-MANUAL68 §3.2.1]. It is a health-records source, not an air-quality one. HDC itself was not opened.
- **"podd"**: the hostname `podd.anamai.moph.go.th` did not resolve, and no Department of Health PM2.5 platform of that name was found. The clean-room platform's name is "podfoon".

---

## 2. Coverage of Song district, Phrae

Distances are straight-line, computed by the author from coordinates the sources publish, measured from the DustBoy device at Song Hospital (18.4602 N, 100.1823 E, Ban Nun subdistrict) [CCDC-STATIONS].

### 2.1 Air4Thai (PCD)

- One station in Phrae province in the all-station feed: **69t "อุตุนิยมวิทยาจังหวัดแพร่"** (Meteorology Center, Phrae), "ต.นาจักร อ.เมือง, แพร่", type `GROUND`, 18.1284 N, 100.1624 E. About **37 km** south of Song Hospital. It reported PM2.5 only; the other five pollutants were `-1` [A4T-JSON].
- Next nearest: 39t Tha Si health-promoting hospital, Ban Dong, Mae Mo, Lampang (about 45 km); 38t Sop Pat, Mae Mo (about 50 km); 40t Mae Mo waterworks (about 59 km); 67t Nan municipality (about 72 km) [A4T-JSON].
- No station is listed in Song district.
- PCD's own answer for areas without a station: "ในระยะที่ยังไม่มีข้อมูลในพื้นที่ของท่าน ประชาชนสามารถใช้ข้อมูลจากสถานีใกล้เคียง และมีกิจกรรมคล้ายกับพื้นที่ของตนเอง" (while there is no data for your area, people can use data from a nearby station in an area with similar activity to their own) [A4T-FAQ].

### 2.2 GISTDA

- The district endpoint for Phrae (`pv_idn=54`) returned all eight districts, including Song (`ap_idn` 5406) [GISTDA-AMPHOE].
- The subdistrict endpoint (`ap_idn=5406`) returned all eight subdistricts of Song, each with an hourly value and a 24-hour average [GISTDA-TAMBON]:

  | Subdistrict | `tb_idn` |
  | --- | --- |
  | บ้านหนุน (Ban Nun) | 980101 |
  | บ้านกลาง (Ban Klang) | 540602 |
  | ห้วยหม้าย (Huai Mai) | 540603 |
  | เตาปูน (Tao Pun) | 540604 |
  | หัวเมือง (Hua Mueang) | 540605 |
  | สะเอียบ (Sa Iap) | 540606 |
  | แดนชุมพล (Dan Chum Phon) | 540607 |
  | ทุ่งน้าว (Thung Nao) | 540608 |

- Spatial resolution is not stated on the site or in the catalogue. Two GISTDA articles give different figures: a 13 March 2566 article says the Himawari-based data "มีรายละเอียดข้อมูลอยู่ที่ 5 x 5 กิโลเมตร" and is served "ทุกๆ 1 ชั่วโมง" (5 x 5 km, every hour) [GISTDA-NEWS23]; an English article dated "01/05/2026" says "a spatial resolution of up to 1 × 1 square kilometre" and "an average error of no more than 4–5 micrograms per cubic metre" against PCD stations [GISTDA-NEWS26]. How grid cells are aggregated to a subdistrict figure is not described.
- On the read date the eight subdistrict hourly values lay between 24.7 and 25.6 µg/m³, a spread of under 1 µg/m³ [GISTDA-TAMBON].

### 2.3 DustBoy (CMU CCDC)

- 43 records carry "แพร่" in the station name. Three are in Song district [CCDC-STATIONS]:

  | `dustboy_id` | Name in the list | Distance from Song Hospital |
  | --- | --- | --- |
  | 5020 | รพ.สอง ต.บ้านหนุน อ.สอง จ.แพร่ (Song Hospital, Ban Nun) | 0 km (reference point) |
  | 6734 | อบต.เตาปูน อ.สอง จ.แพร่ (Tao Pun subdistrict administrative organisation) | about 6 km |
  | 5012 | รพ.สต.สะเอียบ ต.สะเอียบ อ.สอง จ.แพร่ (Sa Iap health-promoting hospital) | about 29 km |

- Nearest outside the district: Thung Khaeo health-promoting hospital, Nong Muang Khai (two records, about 18 km); Rong Kwang Hospital (two records, about 21 km); Nong Muang Khai district health office (about 22 km) [CCDC-STATIONS].
- All 2,313 records had `dustboy_status` `"1"`, so that field does not show whether a device is reporting. The public station page for Song Hospital showed a reading stamped "8 ธันวาคม 2569 12:00 น." [CCDC-SONG]. The other two Song devices were not checked.
- That page showed PM2.5 of 6 µg/m³ at 12:00, while GISTDA's hourly estimate for Ban Nun at the same hour was 25.1 and Air4Thai's hourly value at Mueang Phrae was 25.6 [CCDC-SONG], [GISTDA-TAMBON], [A4T-HIST]. This is one reading on one day; the sources do not explain the gap, and whether the device is indoors or outdoors is not stated in the list.

### 2.4 MOPH

- Province-level figure only, sourced from PCD [MOPH-DASH].

---

## 3. Official Thai thresholds

### 3.1 Ambient air quality standard

**Current instrument.** National Environment Board announcement "กำหนดมาตรฐานคุณภาพอากาศในบรรยากาศโดยทั่วไป พ.ศ. ๒๕๖๙" (ambient air quality standards B.E. 2569), dated **6 January 2569 (2026)**, published in the Royal Gazette vol. 143, special part 20 Ngor, **21 January 2569**, pages 20–24 [NEB-AAQS69]. It consolidates all ambient standards into one announcement.

- Clause 2.7: "(๑) ค่าเฉลี่ยของฝุ่นละอองขนาดไม่เกิน ๒.๕ ไมครอน ในเวลา ๒๔ ชั่วโมง จะต้องไม่เกิน ๓๗.๕ ไมโครกรัมต่อลูกบาศก์เมตร (๒) ค่าเฉลี่ยของฝุ่นละอองขนาดไม่เกิน ๒.๕ ไมครอน ในเวลา ๑ ปี จะต้องไม่เกิน ๑๕ ไมโครกรัมต่อลูกบาศก์เมตร" (the 24-hour average of PM2.5 must not exceed 37.5 µg/m³; the 1-year average must not exceed 15 µg/m³).
- Clause 1.7 repeals the earlier PM2.5 announcement dated 23 June 2565.
- Clause 3.7 lists measurement methods: gravimetric as reference; beta attenuation, TEOM, light scattering and dichotomous sampler as equivalent. Clause 4 ties them to US EPA or EU reference or equivalent methods, or others the PCD Director-General announces.
- Clause 5.3: PM2.5 is measured in ambient air between 1.50 m and 15 m above ground. Clause 6: calculation needs data completeness of at least 75 per cent.
- Clause 7: the Thai air quality index for these pollutants follows criteria the PCD Director-General announces in the Royal Gazette.
- Clause 8: in force from the day after Gazette publication (22 January 2026 by the author's count).
- Read method: the PDF's text layer is garbled; the announcement was read from page images of the board's own copy.

**Earlier instrument (repealed, same values).** Announcement dated 23 June 2565, Royal Gazette vol. 139, special part 163 Ngor, 8 July 2565. Clause 2 kept 50 µg/m³ "จนถึงวันที่ ๓๑ พฤษภาคม พ.ศ. ๒๕๖๖" and set 37.5 µg/m³ "ตั้งแต่วันที่ ๑ มิถุนายน พ.ศ. ๒๕๖๖ เป็นต้นไป" (from 1 June 2566 onward); clause 3 set the annual arithmetic mean at 15 µg/m³ [NEB-PM25-65]. The MOPH 2568 manual and the Air4Thai site still cite this announcement by name [MOPH-MANUAL68 §3.1], [A4T-AQIINFO].

Air4Thai's FAQ states the same figures today: "ค่ามาตรฐานของค่าเฉลี่ย 24 ชั่วโมง ไม่ควรเกิน 37.5 ไมโครกรัมต่อลูกบาศก์เมตร ค่ามาตรฐานของค่าเฉลี่ยราย 1 ปี ไม่ควรเกิน 15 ไมโครกรัมต่อลูกบาศก์เมตร" [A4T-FAQ].

### 3.2 Thai AQI colour bands for PM2.5

Source: PCD announcement "ดัชนีคุณภาพอากาศของประเทศไทย พ.ศ. ๒๕๖๖", dated 16 May 2566, Royal Gazette vol. 140, special part 157 Ngor, 3 July 2566 [RG-AQI66]. The same breakpoints are on the live Air4Thai AQI page, with the colour codes shown below [A4T-AQIINFO].

| AQI | PM2.5, 24-hour average (µg/m³) | Meaning (Thai, as gazetted) | Colour | Hex on Air4Thai |
| --- | --- | --- | --- | --- |
| 0–25 | 0–15.0 | ดีมาก (very good) | ฟ้า (blue) | `#3BCCFF` |
| 26–50 | 15.1–25.0 | ดี (good) | เขียว (green) | `#92D050` |
| 51–100 | 25.1–37.5 | ปานกลาง (moderate) | เหลือง (yellow) | `#FFFF00` |
| 101–200 | 37.6–75.0 | เริ่มมีผลกระทบต่อสุขภาพ (starting to affect health) | ส้ม (orange) | `#FFA200` |
| 201 ขึ้นไป (and above) | 75.1 ขึ้นไป (and above) | มีผลกระทบต่อสุขภาพ (affects health) | แดง (red) | `#F04646` |

- Clause 3: "ดัชนีคุณภาพอากาศ ๑๐๐ มีค่าเทียบเท่าค่ามาตรฐานคุณภาพอากาศในบรรยากาศโดยทั่วไป หากดัชนีคุณภาพอากาศมีค่าสูงเกินกว่า ๑๐๐ แสดงว่าค่าความเข้มข้นของมลพิษทางอากาศเกินมาตรฐาน" (an AQI of 100 equals the ambient standard; above 100 means the concentration exceeds the standard).
- Clause 4.1(1): PM2.5 enters the index as "ค่าเฉลี่ย ๒๔ ชั่วโมงต่อเนื่อง หน่วยไมโครกรัมต่อลูกบาศก์เมตร (มคก./ลบ.ม.) ทศนิยม ๑ ตำแหน่ง หากมีทศนิยมเกิน ๑ ตำแหน่ง ให้ปัดเลขตามหลักสากล" (the continuous 24-hour average in µg/m³ to one decimal place, rounded by the standard rule).
- Clause 4.2: the index is the largest of six pollutant sub-indices. Clause 4.3: within a band the sub-index is a straight-line interpolation between the band's ends.
- Air4Thai's interpretation of the colours: "สีฟ้า เขียว และเหลือง แสดงระดับมลพิษทางอากาศที่ยังอยู่ในเกณฑ์มาตรฐาน โดยสีเหลืองคือใกล้ถึงค่ามาตรฐาน อาจจะมีผลกระทบต่อผู้ที่อ่อนไหวกับมลพิษทางอากาศเป็นพิเศษได้ และเมื่อเกินค่ามาตรฐานจะเป็นสีส้ม และสีแดง" (blue, green and yellow are within the standard, yellow being close to it and possibly affecting especially sensitive people; above the standard it is orange and red) [A4T-FAQ].
- The MOPH manual uses the same five bands as its "ค่าเฝ้าระวังผลกระทบต่อสุขภาพ" (health surveillance values), citing this PCD announcement and a Department of Health announcement of the same subject [MOPH-MANUAL68 table 3].
- DustBoy's documentation prints the same Thai bands but writes the top one as ">75.1" and cites Air4Thai's older page as read in 2021 [CCDC-API].

### 3.3 Who counts as "กลุ่มเสี่ยง"

**PCD (gazetted definition)** [RG-AQI66 clause 2], repeated on Air4Thai [A4T-FAQ]:

> "“ประชาชนกลุ่มเสี่ยง” หมายความว่า ประชาชนที่อาจเสี่ยงต่อการได้รับผลกระทบต่อสุขภาพจากมลพิษทางอากาศมากกว่าประชาชนทั่วไป เช่น ผู้สูงอายุมากกว่า ๖๐ ปีขึ้นไป เด็กเล็กอายุไม่เกิน ๕ ปี หญิงตั้งครรภ์ ผู้ป่วยโรคระบบหัวใจและหลอดเลือด และโรคระบบทางเดินหายใจ เป็นต้น"

Working translation: "at-risk people" means people who may be more at risk of health effects from air pollution than the general public, such as older people aged over 60, young children aged not over 5, pregnant women, and patients with cardiovascular or respiratory disease, among others.

> "“ประชาชนทั่วไป” หมายความว่า ประชาชนนอกเหนือจากประชาชนกลุ่มเสี่ยง" (the general public means people other than at-risk people).

**MOPH manual 2568** [MOPH-MANUAL68]:

- Executive summary: "กลุ่มเสี่ยงทั้งเด็กเล็ก หญิงตั้งครรภ์ ผู้สูงอายุ และผู้ที่มีโรคระบบทางเดินหายใจและระบบหัวใจ เป็นต้น" (risk groups: young children, pregnant women, older people, and people with respiratory or heart disease, among others). No age limits are given.
- Advice table heading: "เด็กเล็ก หญิงตั้งครรภ์ ผู้สูงอายุ และผู้ที่มีโรคประจำตัว" (young children, pregnant women, older people and people with underlying disease) [table 6].
- Department of Disease Control definition used for case notification [§3.2.2]:

  > "ประชาชนกลุ่มเปราะบาง หมายถึง ประชาชนกลุ่มที่ได้รับสัมผัสฝุ่นละอองขนาดไม่เกิน 2.5 ไมครอนในปริมาณที่ไม่มีผลกระทบต่อสุขภาพในกลุ่มประชาชนทั่วไป แต่มีผลกระทบต่อสุขภาพรุนแรงในกลุ่มนี้ ดังนี้ 1.1 ผู้ที่มีความไวต่อการรับสัมผัส เช่น เด็กเล็ก ผู้สูงอายุ หรือหญิงตั้งครรภ์ ... 1.2 ผู้ที่มีโรคประจำตัวหรือมีปัญหาสุขภาพ ... เช่น ผู้ป่วยโรคหอบหืด ผู้ป่วยโรคปอดเรื้อรัง ผู้ป่วยโรคหลอดเลือดหัวใจตีบ เป็นต้น"

  Working translation: "vulnerable people" means those for whom a PM2.5 exposure that does not affect the general public causes severe health effects: (1.1) people sensitive to exposure, such as young children, older people or pregnant women; (1.2) people with underlying disease or health problems, such as patients with asthma, chronic lung disease or coronary artery disease.

  > "ประชาชนกลุ่มรับสัมผัสสูง หมายถึง ประชาชนที่มีโอกาสในการรับสัมผัสฝุ่นละอองขนาดไม่เกิน 2.5 ไมครอน จากการตรวจวัดสิ่งแวดล้อมเกินค่ามาตรฐานและประชาชนที่มีโอกาสรับสัมผัส ... มากกว่าคนทั่วไป เช่น ตำรวจจราจร คนขับรถสาธารณะ คนกวาดถนน พ่อค้าแม่ค้าริมถนน เป็นต้น" ("high-exposure people": those likely to be exposed above the standard or more than others, such as traffic police, public-transport drivers, street sweepers and roadside vendors).

- Wider list for finding vulnerable people [§3.1.1(3)]: "ผู้ป่วยโรคทางเดินหายใจ ผู้ป่วยโรคหลอดเลือดและหัวใจ ผู้ป่วยติดเตียง ผู้สูงอายุ สตรีมีครรภ์ เด็กเล็ก กลุ่มด้อยโอกาส (คนจรจัด) ผู้ประกอบอาชีพที่เสี่ยงต่อการรับสัมผัสมลพิษอากาศมากกว่าคนทั่วไป" (respiratory patients, cardiovascular patients, bedridden patients, older people, pregnant women, young children, disadvantaged people such as the homeless, and occupations with above-average exposure).
- Pollution-clinic register [§4.1]: "ผู้สูงอายุ เด็ก กลุ่มโรคเรื้อรัง โรคปอด โรคหัวใจ โรคความดันโลหิตสูง โรคมะเร็ง" (older people, children, chronic disease, lung disease, heart disease, hypertension, cancer).

**MOPH reporting system, 2570 season.** Counts are kept for five groups: "เด็กเล็ก", "หญิงตั้งครรภ์", "ผู้สูงอายุ", "โรคหัวใจ", "โรคระบบทางเดินหายใจ" (young children, pregnant women, older people, heart disease, respiratory disease) [MOPH-MEASURES], [MOPH-SCREEN].

The lists differ at the edges: only PCD states ages (over 60; not over 5); bedridden patients, hypertension, cancer and outdoor occupations appear in some MOPH lists but not in the five reporting groups; the 2568 daily report form has columns for young children, older people and people with underlying disease, with no pregnancy column [MOPH-MANUAL68 form QAP-F1].

### 3.4 Advice at each level

**PCD announcement, "ข้อควรปฏิบัติ"** [RG-AQI66 table 1], summarised:

| Band (PM2.5 24-h) | General public | At-risk people |
| --- | --- | --- |
| Blue, 0–15.0 | Everyone can live normally. | Same. |
| Green, 15.1–25.0 | Outdoor activity as normal. | Watch for unusual symptoms (frequent cough, difficult or rapid breathing, wheeze, chest tightness or pain, palpitations, nausea, unusual fatigue, dizziness). |
| Yellow, 25.1–37.5 | Reduce time spent on strenuous outdoor activity or exercise. | Wear protection such as a PM2.5 mask whenever outdoors; reduce strenuous outdoor activity; consult a doctor promptly if symptoms appear. |
| Orange, 37.6–75.0 | Wear a PM2.5 mask whenever outdoors; limit strenuous outdoor activity; watch for cough, difficult breathing, eye irritation. | Wear a PM2.5 mask whenever outdoors; avoid strenuous outdoor activity; follow doctor's advice and see a doctor promptly if symptoms appear. |
| Red, 75.1 and above | Everyone: stop outdoor activity; if it cannot be avoided, wear protection every time; see a doctor promptly if symptoms appear; people with underlying disease should stay in a "พื้นที่ปลอดภัยจากมลพิษทางอากาศ" (area safe from air pollution), keep medicine and equipment ready and follow doctor's advice strictly. | Same. |

**MOPH manual 2568, table 6**, right-hand column for "เด็กเล็ก หญิงตั้งครรภ์ ผู้สูงอายุ และผู้ที่มีโรคประจำตัว", summarised [MOPH-MANUAL68]:

| Band | Advice for the risk groups |
| --- | --- |
| 0–15.0 | Normal life, including strenuous outdoor activity. |
| 15.1–25.0 | Avoid long strenuous outdoor activity; watch for symptoms. |
| 25.1–37.5 | Reduce strenuous outdoor activity; wear a fine-dust mask whenever outdoors; see a doctor promptly if symptoms appear; people with underlying disease keep medicine and equipment ready. |
| 37.6–75.0 | Limit strenuous outdoor activity; mask whenever outdoors; stay in a building or room with dust-reducing equipment, "โดยเฉพาะห้องปลอดฝุ่น" (especially a clean room); follow doctor's advice strictly; reduce dust-making activity at home. |
| 75.1 and above | Everyone: stop strenuous outdoor activity; mask whenever outdoors; stay in a room with dust-reducing equipment, especially a clean room; see a doctor promptly if symptoms appear; keep medicine ready. |

The two tables agree on the boundaries. They differ in wording at green and yellow: the MOPH table tells risk groups to avoid long strenuous outdoor activity already at green, and it is the one that names clean rooms.

An older Department of Health announcement, reported on the department's site on 8 January 2562 (2019), used different bands with red starting at 91 µg/m³ [DOH-NEWS62]. The 2568 manual's bands above are the ones aligned with the current standard.

### 3.5 MOPH operational thresholds built on those bands

All from the 2568 manual [MOPH-MANUAL68]; PM2.5 is the 24-hour average.

| Trigger | What the manual attaches to it | Where |
| --- | --- | --- |
| ≤ 37.5 | Level 1; PHEOC "WATCH MODE": monitor and warn, prepare plans, "เตรียมฐานข้อมูลกลุ่มเสี่ยง/ทรัพยากรสาธารณสุข" (prepare the risk-group database and health resources) | table 2, §5.1.1 |
| > 37.5 | Province becomes a disease-surveillance area; health units run environmental-medicine services and screen at OPD/ER with form SCPM-66 | §3.2.1, §4.2 |
| 37.6–75.0 | Level 2; "ALERT MODE": close watch, watch symptoms and warn vulnerable groups, open pollution clinics and clean rooms; warn the public once a day (07:00); province reports weekly, on Fridays by 15:00 | table 2, table 7, §5.1.1, figure 17 |
| > 75.0 | Propose work-from-home for vulnerable groups to the provincial committee | table 1 |
| ≥ 75.1 for 2 consecutive days | Open the provincial PHEOC; close when < 75.1 for 7 consecutive days | figure 15 |
| > 75 for 3 consecutive days ("พื้นที่สีแดง") | Proactive health screening in the community by health staff or village health volunteers, door to door or by mobile unit | §4.2.4, form SCPM-A66 |
| 75.1–150.0 | Level 3; "RESPONSE MODE" level 1; warn twice a day (07:00, 15:00); province reports daily by 15:00 | table 2, table 7, figure 17 |
| > 150 for 5 consecutive days or more | Level 4; "RESPONSE MODE" level 2; warn three times a day (07:00, 12:00, 15:00); consider school closure and work-from-home | table 2, table 7, §5.1.1 |

---

## 4. Health-sector operating practice

### 4.1 The guidance documents

- **"คู่มือการดำเนินงานด้านการแพทย์และสาธารณสุข กรณี หมอกควันและฝุ่นละอองขนาดเล็ก ปี 2568"**, Ministry of Public Health, dated January 2568, 106 pages, hosted by the Department of Health's Health Impact Assessment Division [MOPH-MANUAL68]. It says it revises the 2567 edition and is for "หน่วยงานสาธารณสุขทุกระดับ" (health units at every level). It is the newest edition found; see "Could not confirm" for the 2569 and 2570 editions.
- **The live MOPH reporting system for the 2570 season** (fiscal year 2570, 1 October 2026 onward), which shows what provinces are reporting now [MOPH-DASH], [MOPH-MEASURES].
- A ministry directive summary of 21 April 2569 records a cabinet-level instruction to focus on vulnerable groups and to adjust communication "เมื่อค่าฝุ่น PM2.5 อยู่ในระดับสีเหลือง สีส้ม" (when PM2.5 is at the yellow and orange levels) [MOPH-SPD69].

### 4.2 PHEOC activation

- Criteria figure, 2568 [MOPH-MANUAL68 figure 15]:
  - Province (สำนักงานสาธารณสุขจังหวัด): "เปิด PHEOC ระดับจังหวัด เมื่อ PM2.5 ≥ 75.1 มคก./ลบ.ม. ติดต่อกัน 2 วัน" and "ปิด ... เมื่อ PM2.5 < 75.1 มคก./ลบ.ม. ติดต่อกัน 7 วัน" (open at 75.1 or more for 2 consecutive days; close below 75.1 for 7 consecutive days).
  - Health region: open when 2 or more provinces have opened; close when the provinces close.
  - Department: open when 2 or more health regions have opened.
  - Ministry: open when 3 or more health regions have opened, "ขึ้นอยู่กับความเร่งด่วน/นโยบาย" (depending on urgency and policy).
- Note under the figure: "กรณีจังหวัดที่ไม่มีสถานีตรวจวัดคุณภาพอากาศของกรมควบคุมมลพิษ หรือสถานีตรวจวัดที่ได้มาตรฐานให้พิจารณาค่าฝุ่นละอองจากสถานีตรวจวัดที่ใกล้ที่สุด - การเปิด PHEOC ขึ้นอยู่กับดุลพินิจของผู้บริหาร" (for a province with no PCD station or standard station, consider the value from the nearest station; opening a PHEOC is at the executives' discretion).
- The manual is not uniform on the trigger. The executive summary says "≥75.1 ... ติดต่อกัน 2 วัน"; table 1 says "> 75 ... ติดต่อกัน 2 วัน"; the text for level 2 (37.6–75.0) says "ให้เปิดศูนย์ตอบโต้ภาวะฉุกเฉิน" (open the emergency operation centre), while the response table for the same band says "เตรียมคำสั่งฯ และผัง ICS" (prepare the order and command chart) and level 3 says the provincial chief medical officer "พิจารณาเปิดศูนย์" (considers opening) [MOPH-MANUAL68 pp. ก–ข, tables 1–2, §5.1.1].
- No district-level PHEOC criterion appears. Level 1 refers to "แผนปฏิบัติการฯ ระดับอำเภอ" (the district-level action plan), and the province report form has a field "ระดับจังหวัด ... มี (ระบุอำเภอ)" (province level: yes, specify district) [MOPH-MANUAL68 §5.1.1, form QAP-F1].
- On the read date the system showed no provincial or regional PHEOC open [MOPH-DASH].

### 4.3 What must be recorded or reported

**Before the season ("ระยะเตรียมการ", September–November)** [MOPH-MANUAL68 §1.6.1]

- "สำรวจและจัดทำทะเบียนกลุ่มเสี่ยงสำคัญ สำหรับวางแผนการดำเนินงาน การสื่อสารแจ้งเตือน การดูแลและสนับสนุนอุปกรณ์และเวชภัณฑ์ในการป้องกันสุขภาพ และการติดตามเฝ้าระวังอาการในช่วงวิกฤต" (survey and make a register of key risk groups, for planning, warning, care and supply of protective equipment and medicines, and for following up symptoms during the crisis period).
- Survey risk groups and stock personal protective equipment; survey and prepare equipment for clean rooms in health facilities and places with risk groups.
- The manual does not prescribe the register's fields or format.

**Village health volunteers (อสม.)** [MOPH-MANUAL68 §4.5]

- Preparation: "สำรวจ จัดทำทะเบียน ประชาชนกลุ่มเสี่ยงในพื้นที่รับผิดชอบ" (survey and register at-risk people in the volunteer's area), advise families with a risk-group member to prepare a clean room, and prepare medicines and masks.
- When dust exceeds the standard: watch risk groups for symptoms using a symptom assessment form. No symptom: the family health leader keeps watch. One symptom: close watch. More than one: inform the volunteer, who informs local health staff or takes the person to a facility, and a clean room is prepared at home.
- The volunteer also passes on the daily dust level "จากแหล่งตรวจวัดของจังหวัดหรือพื้นที่ใกล้เคียง" (from the province's or a nearby area's measuring source) and acts as coordinator in "การรายงานการเฝ้าระวังสุขภาพกลุ่มเสี่ยง" (reporting on health watch of risk groups).
- The text cites "แบบฟอร์ม QAP-F4" for the symptom assessment; that form was not found in the PDF's appendix.

**Proactive screening** [MOPH-MANUAL68 §4.2.4, forms SCPM-A66, QAP-F2]

- Triggered in red areas (above 75 µg/m³ for 3 consecutive days). Form SCPM-A66 is used at village level and is to "สอบถามเน้นในประชาชนกลุ่มเปราะบาง (เด็ก ผู้สูงอายุ หญิงมีครรภ์ ผู้มีโรคประจำตัว และผู้ป่วยติดเตียง)" (focus on vulnerable people: children, older people, pregnant women, people with underlying disease and bedridden patients). It records respiratory, cardiovascular, eye and skin symptoms.
- Form QAP-F2 (self-survey through 4Health) records sex, age, subdistrict/district/province, underlying diseases, a symptom checklist for the past week, and six protective behaviours.

**Illness surveillance and case notification** [MOPH-MANUAL68 §3.2]

- Source: HDC. Variables: facility, sex, occupation, week of treatment, diagnosis by ICD-10. Facilities send data daily, or at least each Thursday. Weekly reports December–April, monthly May–November.
- ICD-10 groups: J44 (except J44.2), J45 and J44.2, I21, I22, I24, H10, L30.9, L50, and Z58.1 "Exposure to air pollution".
- A hospital finding one patient meeting the criteria notifies the provincial health office weekly on form บจ 30/3; the province reports on form บร 31/1 through the Department of Disease Control's event-based system within 3 days, or 1 day if urgent.

**Province report during an event, form QAP-F1** [MOPH-MANUAL68 §5.1.4, table 10, figure 17, appendix 1]

- Fields: PHEOC open or not at region and province level, with dates and districts; general situation; injuries and deaths per day; narrative under each of the four measures; "จำนวนประชากรกลุ่มเสี่ยงที่ต้องเฝ้าระวังในพื้นที่" (number of at-risk people to be watched in the area) as cumulative counts of young children, older people and people with underlying disease; cumulative pollution clinics, online clinics and clean rooms opened and people served; a further row of cumulative counts headed "ประชาชน", "เด็กเล็ก", "ผู้สูงอายุ", "ผู้ที่มีโรคประจำตัว" and "รวม" (public, young children, older people, people with underlying disease, total) that carries no label saying what is counted; problems and suggestions; photographs; reporter's name, position, phone and unit.
- Province-level content listed in table 10: daily PM2.5 situation; number of people affected; outpatients in the surveillance disease groups; hotspot counts; activities to reduce impact.
- Responsible: the provincial health office, reporting to the health region office with copies to the Department of Health and the Public Health Emergency Division.
- Frequency: weekly on Fridays by 15:00 at 37.6–75.0; daily at 15:00 at 75.1 and above, with "สสจ. ตัดข้อมูล 12.00 น. รายงานภายใน เวลา 15.00 น." (the province cuts data at 12:00 and reports by 15:00); a summary report when the provincial PHEOC closes.

**What the 2570 system collects** [MOPH-DASH], [MOPH-MEASURES], [MOPH-SCREEN], [MOPH-MASK], [MOPH-PHEOC]

- PHEOC status per province and health region (open, closed, never opened).
- "การดูแลสุขภาพเชิงรุก" (proactive health care), marked "ข้อมูลจาก สสจ." (data from provincial health offices): daily and cumulative people cared for, split into the five groups in 3.3, against a per-province target; national target shown as 10,516,475 people. Defined on the page as medical and public-health activities to care for and watch people's health during the dust period, "ประกอบด้วยกิจกรรมใดกิจกรรมหนึ่งหรือหลายกิจกรรมร่วมกัน ได้แก่ การสื่อสารความเสี่ยงเพื่อป้องกันและดูแลสุขภาพ การสนับสนุนสื่อเผยแพร่ประชาสัมพันธ์ การสนับสนุนหน้ากากป้องกันฝุ่น การคัดกรองสุขภาพเชิงรุก เป็นต้น" (one or more of: risk communication, providing publicity materials, providing dust masks, proactive health screening, and so on).
- Masks: cumulative pieces of surgical masks and N95, for the general public and for vulnerable people, the latter split by the same five groups.
- Clean rooms in health facilities: rooms meeting the standard against target, per province and by facility type (รพศ., รพท., รพช., รพ.สต.). มุ้งสู้ฝุ่น (dust-protection nets): sets per day.
- Twelve tracked items under four measures, reported per province as done or not: 1.1 proactive communication; 1.2 low-pollution organisations; 2.1 surveillance, rapid warning, digital data linkage and "แผนที่ความเสี่ยง" (risk map); 2.2 protecting vulnerable groups (work-from-home or no-outdoor-activity proposals "โดย คกก.ระดับจังหวัด / ระดับอำเภอ" (by provincial or district committees), and clean rooms and nets "ให้ครอบคลุมกลุ่มเสี่ยงทุกพื้นที่" (covering risk groups in every area)); 3.1 pollution clinics and environmental medicine; 3.2 appointments through หมอพร้อม; 3.3 proactive care teams; 3.4 protective equipment for risk groups; 3.5 health checks for forest firefighters; 4.1 PHEOC management; 4.2 budget mechanisms; 4.3 use of the Public Health Act and the occupational and environmental disease law.
- Other panels come from other bodies: confirmed cases from the Department of Disease Control (updated Mondays at 16:30), inpatients from the ministry's ICT centre, pollution-clinic patients from Nopparat Rajathanee Hospital, appointments from the Digital Health Office, behaviour survey from the Department of Health.
- On the read date 13 of 76 provinces had reported; Phrae showed 2 of 12 items.

**Clean rooms** [MOPH-MANUAL68 §1.3, §3.3], [DOH-PODFOON], [DOH-PODFOON-CHK]

- 2568 target: at least 5,000 rooms, in every MOPH facility including health-promoting hospitals, plus child centres, schools and private premises.
- The Department of Health registry classifies rooms by location down to subdistrict, by assessment status ("ห้องที่ผ่านการประเมินตนเอง" self-assessed, "ห้องที่ผ่านการประเมินโดยเจ้าหน้าที่" assessed by an officer), by type (household or public building) and by 17 building categories, and shows capacity in people. Officers register as assessors and log in.
- The household checklist has nine yes/no items (clean room without dust-collecting items; no indoor pollution source; doors, windows and gaps closed; dust-reduction measures around the room; an air cleaner sized to the room with temperature not over 30 °C; ventilation when dust is low; daily cleaning; no smoking; a green buffer). No indoor PM2.5 limit appears on that page. The checklist text was read through a summarising tool, not verbatim.

### 4.4 Which air-quality sources MOPH tells health units to use

From the 2568 manual [MOPH-MANUAL68 table 4, figure 3, figure 17]:

- Table 4, daily 24-hour average PM2.5:
  - PCD, Air4Thai: "วิเคราะห์แนวโน้มสถานการณ์มลพิษทางอากาศเฉพาะระดับ PM2.5 เพื่อนำไปเชื่อมโยงกับข้อมูลทางสุขภาพ" (analyse the PM2.5 trend to link with health data).
  - Measuring devices, with DustBoy listed first (`cmuccdc.org/daily`): "สำหรับพื้นที่ที่ไม่มีสถานีตรวจวัดคุณภาพอากาศของกรมควบคุมมลพิษ ใช้เฝ้าระวัง และสื่อสารเตือนภัยเบื้องต้น" (for areas with no PCD station, used for watch and preliminary warning).
  - GISTDA (เช็คฝุ่น app, `pm25.gistda.or.th`): the same wording.
- Figure 3 orders the sources: (1) stations using standard and equivalent methods from PCD or Bangkok; (2) for areas without a station, satellite-based data and sensor-based data, "ทั้งนี้ ให้พิจารณาข้อมูลแนวโน้มจุดความร้อนควบคู่ไปด้วย" (and consider hotspot trends alongside). It lists strengths and limits: standard instruments "มีไม่ครบทุกจังหวัด บางพื้นที่" (not in every province or area); satellite data covers the country "ลงได้ถึงระดับตำบล" (down to subdistrict level); sensors cover many areas but "ค่าที่วัดได้อาจคลาดเคลื่อน เมื่อมีความชื้นในบรรยากาศสูง" (readings may be off when humidity is high).
- The illness-notification definition counts an area as affected when a PCD station, a Bangkok station, or another government station using instruments certified by PCD reads a 24-hour average above 37.5 µg/m³ [MOPH-MANUAL68 §3.2.2].
- The reporting chart lists Air4Thai, GISTDA, windy.com and the online pollution clinic as sources for following the situation [MOPH-MANUAL68 figure 17].

### 4.5 What the sources say about the district office

- Named as a warning channel: "ส่วนภูมิภาค ได้แก่ สำนักงานสาธารณสุขจังหวัด สำนักงานสาธารณสุขอำเภอ และโรงพยาบาลส่งเสริมสุขภาพระดับตำบล" (regional administration: provincial health offices, district health offices and subdistrict health-promoting hospitals) [MOPH-MANUAL68 §3.1.2].
- Community measures are to be driven through "คณะกรรมการพัฒนาคุณภาพชีวิตระดับอำเภอ (พชอ.)" (the district quality-of-life development committee) or the provincial public health committee [MOPH-MANUAL68 §2.2].
- Village health volunteers report through "ระบบปกติของหน่วยบริการ" (the service unit's normal system) to the health-promoting hospital [MOPH-MANUAL68 §4.2].
- Every report form and every reporting line in the manual and in the 2570 system is addressed to the province or above. The sources are silent on what a district office itself must keep or send, and on how a province collects its figures from districts.

---

## Open points for the health office

1. **Which reading stands for Song district.** PCD's only Phrae station is about 37 km away in another district. MOPH's manual permits satellite and sensor data for areas without a station "for watch and preliminary warning", and says to use the nearest station for PHEOC decisions. Which source, or which combination, the office treats as its figure is its decision, and may need to match what the provincial health office uses.
2. **Hourly or 24-hour.** Every official threshold found is defined on the 24-hour average. PCD describes hourly values as a short-term watch for sensitive people. Whether the office acts on hourly values at all is undecided in the sources.
3. **Which band triggers action for vulnerable people.** The PCD and MOPH tables start advice for risk groups at green or yellow; MOPH operational steps start at 37.6 (alert), 75.1 for 2 days (PHEOC) and above 75 for 3 days (proactive screening). Which of these the office adopts for its own work is for it and the province to set.
4. **Who is in the register.** The five reporting groups, PCD's age limits (over 60; not over 5), and the wider MOPH lists (bedridden, hypertension, cancer, outdoor workers) do not coincide. The manual requires a risk-group register but leaves its content to the area.
5. **What the province requires from the district.** Reporting to MOPH is by the provincial health office. The district's own obligations, forms and deadlines are not in the national sources and would come from Phrae provincial health office.
6. **Attribution and permission.** DustBoy requires an approved account, a key and visible attribution. GISTDA lists no licence and reserves rights on its site. PCD publishes no reuse terms and describes a written-request route for data. Whether the office asks any of them for written permission or an agreement is its call.
7. **Status of the DustBoy devices in the district.** Two of the three sit at MOPH facilities (Song Hospital, Sa Iap health-promoting hospital). Who maintains them, whether they are outdoors, and whether they are calibrated are questions for the facilities and CCDC.
8. **Which edition of the manual is in force locally.** The 2568 edition was read; the system is in its 2570 season. The office should confirm the edition and any provincial order it works under, including the PHEOC trigger, which the 2568 edition states in more than one way.

## Could not confirm

- **2569 and 2570 editions of the MOPH manual** — UNCONFIRMED. A 2569 edition is cited in a journal reference list seen only in a search index (secondary); no copy was found on MOPH sites. No 2570 edition was found. All thresholds in 3.5 and 4.2–4.4 are from the 2568 edition and may have changed.
- **Whether PCD has issued a new AQI announcement under clause 7 of the 2569 standard** — not found by search; `www.pcd.go.th` could not be loaded because its certificate had expired. The live Air4Thai page shows the 2566 breakpoints.
- **Royal Gazette site copies of both National Environment Board announcements** — the old Gazette path returned HTTP 403 and a guessed new path 404. Both were read from the board's own site, which reproduces the Gazette pages.
- **The Department of Health announcement on health surveillance values** that the manual cites — the current text was not located. Its bands are taken from the manual's table. The 2019 news page describes an older version.
- **Air4Thai terms of use, rate limits and the content of the "procedure for requesting data" pop-up** — none found; the pop-up is an image in the app and was not read. Absence of stated terms is not permission.
- **Whether the undocumented Air4Thai endpoints are stable or intended for third parties** — not stated anywhere read.
- **A PCD dataset on data.go.th** ("ข้อมูลคุณภาพอากาศและระดับเสียง") appeared in a search index but returned HTTP 404 — UNCONFIRMED.
- **GISTDA spatial resolution today, the aggregation method to subdistrict, accuracy in Phrae, and any rate limit or reuse licence** — not stated on the site or catalogue; the two article figures (5 km, 1 km) conflict and the newer article's date format is ambiguous.
- **Whether GISTDA's bot protection or Air4Thai's certificate chain blocks requests from a Cloudflare Worker** — not tested.
- **DustBoy response format, rate limit for government accounts, approval time, sensor calibration, and whether the Song devices are outdoor units** — the documentation shows no schema without login and gives the 10-per-hour figure for general-public accounts only. CCDC's calibration and evaluation reports were not read.
- **Live status of the Tao Pun and Sa Iap DustBoy devices** — not checked.
- **4Health and HDC** — 4Health failed to load (certificate chain); HDC was not opened. Statements about them come from the MOPH manual.
- **Clean-room checklist wording, registry record fields and API response** — read through a summarising tool; the API was not called.
- **Form QAP-F4** (village health volunteer symptom assessment) — cited in the manual but not found in the PDF.
- **Any Phrae provincial order, district-level form or local PHEOC criterion** — not searched; provincial and district sources were outside the sites read.
- **Distances** are the author's straight-line calculations from published coordinates, not figures from any source.

---

## Sources

All read 2026-12-08.

### Pollution Control Department and National Environment Board

| ID | Page or document | URL |
| --- | --- | --- |
| A4T-WEB | Air4Thai web app v3 (pages and text read from the app's script bundles) | https://air4thai.pcd.go.th/webV3/ |
| A4T-AQIINFO | Air4Thai · AQI information page | https://air4thai.pcd.go.th/webV3/#/AQIInfo |
| A4T-FAQ | Air4Thai · FAQ page | https://air4thai.pcd.go.th/webV3/#/Faq |
| A4T-JSON | Air4Thai all-station JSON | https://air4thai.pcd.go.th/services/getNewAQI_JSON.php |
| A4T-REGION | Air4Thai regional station JSON used by the web app | https://air4thai.com/forweb/getAQI_JSON.php?region=1 |
| A4T-HIST | Air4Thai hourly history JSON, station 69t | https://air4thai.com/forweb/getHistoryData.php?stationID=69t&param=PM25&type=hr&sdate=2026-12-07&edate=2026-12-08&stime=00&etime=23 |
| A4T-STATION | Air4Thai seven-day station JSON, station 69t | https://air4thai.com/forweb/getStationData.php?stationID=69t |
| A4T-MANUAL | PCD manual on reporting, providing and requesting air quality data, revision 5, March 2569 | https://air4thai.pcd.go.th/document_download/manual_2569.pdf |
| RG-AQI66 | PCD announcement on the Thai air quality index B.E. 2566, Royal Gazette vol. 140 special part 157 Ngor, 3 July 2566 | https://ratchakitcha.soc.go.th/documents/140D157S0000000000300.pdf |
| NEB-AAQS69 | National Environment Board announcement on ambient air quality standards B.E. 2569, Royal Gazette vol. 143 special part 20 Ngor, 21 January 2569 | https://neb.onep.go.th/api/documentfile/6971a1c86c7dc41ed85bdd7c (from https://neb.onep.go.th/notifies/PrakatKoKoWoLo/1) |
| NEB-PM25-65 | National Environment Board announcement on the PM2.5 ambient standard, Royal Gazette vol. 139 special part 163 Ngor, 8 July 2565 (repealed) | https://neb.onep.go.th/api/documentfile/62cb933249997343949b7ba0 (from the same list page) |

### GISTDA

| ID | Page or document | URL |
| --- | --- | --- |
| GISTDA-OD | GISTDA Open Data · "ข้อมูล PM2.5 ของระบบเช็คฝุ่น" | https://opendata.gistda.or.th/dataset/pm2-5 |
| DATAGO-PM25 | Open Government Data of Thailand · same dataset | https://data.go.th/en/dataset/pm2-54 |
| GISTDA-WEB | PM2.5 tracking site (text read from its script bundle) | https://pm25.gistda.or.th/ |
| GISTDA-AMPHOE | District values, Phrae | https://pm25.gistda.or.th/rest/getPm25byAmphoe?pv_idn=54 |
| GISTDA-TAMBON | Subdistrict values, Song district | https://pm25.gistda.or.th/rest/getPm25byTambon?ap_idn=5406 |
| GISTDA-24H | Last 24 hours, Song district | https://pm25.gistda.or.th/rest/getPM25byAmphoe24hrs?ap_idn=5406 |
| GISTDA-NEWS23 | GISTDA article "เช็คฝุ่น PM 2.5 ด้วยข้อมูลจากอวกาศ", 13 March 2566 | https://www.gistda.or.th/th/news/%E0%B9%80%E0%B8%8A%E0%B9%87%E0%B8%84%E0%B8%9D%E0%B8%B8%E0%B9%88%E0%B8%99-pm-2-5-%E0%B8%94%E0%B9%89%E0%B8%A7%E0%B8%A2%E0%B8%82%E0%B9%89%E0%B8%AD%E0%B8%A1%E0%B8%B9%E0%B8%A5%E0%B8%88%E0%B8%B2%E0%B8%81/ |
| GISTDA-NEWS26 | GISTDA article "Combatting the PM2.5 Crisis with GISTDA", dated "01/05/2026" | https://gistda.or.th/news/combatting-the-pm2-5-crisis-with-gistda-from-research-to-the-check-phoon-app-technology-for-all/ |

### CMU Climate Change Data Center

| ID | Page or document | URL |
| --- | --- | --- |
| CCDC-API | CMUCCDC Open API documentation, version 1.0 | https://open-api.cmuccdc.org/ |
| CCDC-HOME | CCDC main site | https://www.cmuccdc.org/ |
| CCDC-STATIONS | Station list JSON (older URL, answered without a key) | https://www.cmuccdc.org/api/ccdc/stations |
| CCDC-VALUE | Station value JSON (returned "Access denied") | https://www.cmuccdc.org/api/ccdc/value/5020 |
| CCDC-SONG | Public station page, Song Hospital | https://www.cmuccdc.org/song |

### Ministry of Public Health

| ID | Page or document | URL |
| --- | --- | --- |
| MOPH-MANUAL68 | MOPH operations manual for haze and fine dust, 2568 edition, January 2568 | https://hia.anamai.moph.go.th/web-upload/12xb1c83353535e43f224a05e184d8fd75a/202501/m_magazine/35644/5191/file_download/a9075e431adace6c34275d02c33fef15.pdf |
| MOPH-DASH | MOPH PM2.5 reporting and emergency response system · national dashboard | https://pm25.moph.go.th/dashboard.php |
| MOPH-MEASURES | Same system · measures 1–4 by province | https://pm25.moph.go.th/dashboard_measures.php |
| MOPH-SCREEN | Same system · proactive screening report | https://pm25.moph.go.th/query_top10_screening.php |
| MOPH-MASK | Same system · mask support report | https://pm25.moph.go.th/query_mask_support.php |
| MOPH-PHEOC | Same system · PHEOC status by province | https://pm25.moph.go.th/pheoc_list.php |
| MOPH-LOGIN | Same system · staff sign-in page | https://pm25.moph.go.th/index.php |
| MOPH-SPD69 | MOPH summary of directives, meeting 5/2569, 21 April 2569 (PM2.5 item only) | https://spd.moph.go.th/wp-content/uploads/2026/04/Summary-TMM-21-4-69-v3-edit.pdf |
| DOH-PODFOON | Department of Health clean-room platform | https://podfoon.anamai.moph.go.th/ |
| DOH-PODFOON-API | Same platform · Open API page | https://podfoon.anamai.moph.go.th/api |
| DOH-PODFOON-CHK | Same platform · household clean-room checklist | https://podfoon.anamai.moph.go.th/checklist |
| DOH-NEWS62 | Department of Health news on its surveillance-value announcement, 8 January 2562 | https://www.anamai.moph.go.th/th/news-anamai/37858 |
