# Legacy Security Risk Register

Security and privacy findings about the legacy Care Map (React on Cloudflare Pages, a Pages Function proxy, Google Apps Script and one Google Spreadsheet), as found in the discovery audit of commit `2d8e958` on 2026-12-08.

**How to read this register (ADR-0019)**

- Remediation of the legacy system is **not** part of the replatforming project.
- Every entry is **Open**. Deferring a fix is **not** acceptance of the risk; nobody has accepted any of these.
- "Proposed for separate task" marks findings the auditor judges urgent enough to put forward as a separate security remediation task. That task needs its own consideration and approval. Nothing here authorises a change to legacy production.
- Evidence is a code location. No secret value, endpoint URL or personal data is recorded here.
- "Checked" says who confirmed the finding against the code: **Direct** means re-read during the discovery session; **Audit** means reported by the audit pass and not re-read.
- Severity is the auditor's judgement, not a formal risk assessment.

| ID | Finding | Evidence | Severity | Checked | Proposed for separate task |
|---|---|---|---|---|---|
| L-01 | The Apps Script web app accepts anonymous requests, and what appears to be its live deployment URL is committed to the repository. | `gas/appsscript.json:8`; `.dev.vars.example:12` | High | Direct | Yes |
| L-02 | The Pages Function forwards any request to Apps Script with no authentication, origin check, rate limit or shared secret, and Apps Script can also be called directly, bypassing Cloudflare. | `functions/api/gas.ts:37-64` | High | Direct | Yes |
| L-03 | `register` is public and unauthenticated and appends rows to the users sheet, with no rate limit or captcha. The current frontend does not call it. | `gas/Main.gs:47-51`; `gas/Admin.gs:88-142` | High | Direct | Yes |
| L-04 | The legacy `login` and `change_pass` endpoints are still live and public; the password check compares an unsalted client-side SHA-256 hash, which is effectively the password. The current frontend does not call them. | `gas/Main.gs:37-41`; `gas/Auth.gs:227` | High | Audit | Yes |
| L-05 | The patient list returns every field, including the national ID, for every patient in scope in one call. | `gas/Data.gs:39`, `:58-86` | High | Direct | Yes |
| L-06 | Reading the full patient list is not audited (the audit call was removed for speed). Detail-view and export audit entries are written from the browser and can be skipped. | `gas/Data.gs:81-83`; `src/components/patient/PatientDetailAccordion.tsx:18-27` | High | Direct (first part) | No |
| L-07 | The session token travels in the URL query string on every request and is forwarded in the URL to Google. | `src/lib/gasClient.ts:162-165`; `functions/api/gas.ts:46-47` | High | Direct | No |
| L-08 | The session token and user profile are kept in browser localStorage, readable by any script on the origin, valid for 8 hours. | `src/store/appStore.ts:72-77` | Medium | Direct | No |
| L-09 | Google sign-in checks only the audience of the ID token; it does not check `email_verified` or the issuer, and has no lockout. | `gas/Auth.gs:516-529` | Medium | Direct | No |
| L-10 | Any user whose unit code is `00588` has full read and write access to every unit, whatever their role. | `gas/Data.gs:505-510` | Medium | Direct | No |
| L-11 | The list export is a ZIP with legacy encryption whose password is the exporter's unit code. The emergency evacuation list is an unencrypted spreadsheet with names, addresses and phone numbers. | `src/lib/excelExport.ts:6-8`, `:85-86`; `src/hooks/useEmergencyExport.ts:62-77`, `:105` | Medium | Direct (emergency list) | No |
| L-12 | The audit log is a sheet in the same spreadsheet as the data, editable by its owner, with failures swallowed. It stores national IDs in before/after values. There is no viewer and no retention rule. | `gas/Data.gs:475-478`; `gas/Audit.gs:76-79` | Medium | Audit | No |
| L-13 | The public dashboard can be configured to group by any patient column, including national ID or name, and is served without login. Per-subdistrict counts have no small-number suppression. | `gas/Dashboard.gs:90-101`, `:459-460` | Medium | Audit | No |
| L-14 | No legal basis, privacy notice, consent, retention or data-subject-request handling exists anywhere. Hidden and deceased records are kept indefinitely. | Repository-wide search | Medium | Direct | No |
| L-15 | Administrators edit the spreadsheet directly, bypassing validation and audit; the app has a "refresh from sheet" button for this. | `gas/Admin.gs:23-54` | Medium | Audit | No |
| L-16 | Home coordinates are sent to Google Maps through outbound links, and the map viewport to OpenStreetMap tile servers. | `src/components/patient/PatientCard.tsx:147` | Low | Audit | No |
| L-17 | The session signing secret is stored in a sheet cell and written to the Apps Script log at setup; a setup helper logs a plaintext password. | `gas/Setup.gs:460`, `:477`, `:68` | Low | Audit | No |
| L-18 | Browser-automation artifacts that may show patient data are in git history. | See ADR-0018 (investigation pending) | Unknown | Metadata only | Tracked in ADR-0018 |
| L-19 | The legacy system has no automated tests, no CI and no staging environment, so any change to it is unverified before it reaches production. | `package.json:6-12` | Context | Audit | No |
| L-20 | All patient data already passes through a Cloudflare Pages Function and Google Apps Script. This is a fact for the legal and privacy review, not a code defect. | `functions/api/gas.ts`; `gas/` | Context | Direct | Refer to legal review |

## Not established

These could not be determined from the repository and affect how serious some entries are:

- Whether the committed Apps Script URL (L-01) is the live production deployment.
- Whether the older "index.html on Apps Script" system is still in use, which decides whether L-03 and L-04 endpoints can be switched off without effect.
- Who has edit access to the spreadsheet (L-12, L-15).
- Whether the session cleanup trigger is installed.
