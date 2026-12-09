# Cloudflare Workers + D1 as a host for Thai health-registry data

Research note. Status: findings only, not legal advice and not a conclusion on lawfulness.
All sources were read on **2026-12-08**. Source IDs in square brackets resolve to URLs in [Sources](#sources).
Thai-language quotes are followed by a working translation by the author of this note; the Thai text governs.
English versions of the PDPA and the PDPC notifications are marked "Unofficial Translation" by the PDPC itself.

## Summary

1. **Data location.** D1 has no Thailand option: only best-effort location hints (`apac` is the nearest) and three guaranteed jurisdictions (`eu`, `us`, `fedramp`). Workers run wherever the request lands; code and secrets are deployed globally; Workers Logs and Zero Trust logs "may be stored in Cloudflare's core data centers globally" unless an Enterprise add-on restricts them to the EU or US.
2. **Contract.** Cloudflare's DPA (v6.4) makes the customer the controller and Cloudflare the processor and names the Self-Serve Subscription Agreement as a "Main Agreement", but the Self-Serve agreement's own incorporation clause is worded around EU/UK and Californian data. The Data Localization Suite is an "Enterprise-only paid add-on"; Thailand is not a region; Singapore is the only South-East Asian region.
3. **PDPA.** Sections 28 and 29 allow a foreign transfer on one of three routes: an adequate destination, a listed exception, or "suitable protection measures" (approved contract clauses, certification, or binding corporate rules). The PDPC notifications also define "sending or transferring" so as to exclude cloud storage that no one outside the sender can access; whether that applies here is a legal question.
4. **Public-sector rules.** The National Cyber Security Committee's cloud standard (in force for state agencies by its own terms) requires a primary data centre in Thailand only for data rated high impact, and sets certification duties at every level. The Digital Government Development Committee's cloud framework says government data "should be in Thailand" at rest, with discretion for the agency head, but the latest text found is a draft.
5. **Limits.** Workers Free: 10 ms CPU, 50 subrequests, 100,000 requests/day, 5 cron triggers. D1 Free: 500 MB per database, 5 GB total, 10 databases, 5 million rows read and 100,000 rows written per day, 7-day Time Travel. Zero Trust Free: 50 users; one-time PIN, Google and generic OIDC/SAML are all available.

---

## 1. Data location on Cloudflare

### 1.1 D1

| Control | What the documentation says | Source |
| --- | --- | --- |
| Default | "By default, D1 will automatically create your primary database instance in a location close to where you issued the request to create a database." | [CF-D1-LOC] |
| Location hints | `wnam`, `enam`, `weur`, `eeur`, `apac` (Asia-Pacific), `oc` (Oceania). "Providing a location hint does not guarantee that D1 runs in your preferred location. Instead, it will run in the nearest possible location (by latency) to your preference." | [CF-D1-LOC] |
| Jurisdictions | `eu`, `us`, `fedramp` only. "Jurisdictions are used to create D1 databases that only run and store data within a region". Set only at creation; cannot be changed later. | [CF-D1-LOC] |
| Thailand | Not offered as a hint or a jurisdiction. The page does not name the countries or cities inside `apac`. | [CF-D1-LOC] |
| Read replicas | Off unless enabled. When enabled, "D1 automatically creates a read replica in every available region"; with a jurisdiction set, replicas stay inside it. | [CF-D1-LOC] |
| Access path | "Workers may still access the database constrained to a jurisdiction from anywhere in the world. The jurisdiction constraint only controls where the database itself runs and persists data." | [CF-D1-LOC] |
| Encryption | At rest with AES-256; "Encryption keys are managed by Cloudflare". In transit over TLS. | [CF-D1-SEC] |
| Durability | "Writes need to be durably persisted across several locations". The page does not say which locations. | [CF-D1-LIMITS] |

The Data Localization Suite compatibility table adds, for D1: "Jurisdictional Restrictions (data location / storage) options are not supported today" under Customer Metadata Boundary [CF-DLS-COMPAT]. That sentence sits beside the D1 page that documents `eu`/`us`/`fedramp` jurisdictions; the two pages were not reconciled by any text found.

### 1.2 D1 Time Travel and backups

- Time Travel "is always on"; restore window is 7 days (Workers Free) or 30 days (Workers Paid) [CF-D1-TT].
- The Time Travel page is **silent on where history is stored**. The only location statement found is the jurisdiction sentence in 1.1 ("runs and persists data").
- Longer-term backup is a customer-built export to R2, so its location is the R2 bucket's location [CF-D1-TT].
- Files imported with `d1 execute` are "uploaded to R2" [CF-D1-LIMITS]; the bucket location for that step is not stated.

### 1.3 Workers execution

- "By default, Workers and Pages Functions run in a data center closest to where the request was received." [CF-W-PLACEMENT]
- Cloudflare's network page lists three Thai locations: Bangkok, Chiang Mai and Surat Thani [CF-NETWORK]. Nothing found guarantees that a request from Thailand is served there.
- Smart Placement (all plans) can move execution towards a back end; it "only considers locations where the Worker has previously run" [CF-W-PLACEMENT].
- Restricting execution to a region needs Regional Services on a custom domain, an Enterprise add-on (section 2.4). Even then: "Workers code and secrets are deployed globally to all Cloudflare data centers", and Regional Services "does not apply to other Worker triggers, like Queues or Cron Triggers" nor to outgoing subrequests [CF-DLS-WORKERS]. `workers.dev` hostnames are not supported by any Data Localization feature [CF-DLS-COMPAT].
- Cloudflare's own note: "It is recommended to not store any Personally Identifiable Information (PII) in the Workers code." [CF-DLS-WORKERS]

### 1.4 Workers Logs / observability

- "All newly created Workers will come with the observability setting enabled by default." [CF-W-LOGS]
- "Cloudflare-stored Workers Logs, including invocation logs, follow your account's Customer Metadata Boundary setting when one is configured. If no boundary is configured, logs may be stored in Cloudflare's core data centers globally." [CF-W-LOGS]
- Invocation logs contain "details such as the Request, Response, and related metadata"; for fetch handlers the message is `<Method> <URL>`. Anything passed to `console.log` is stored too. Invocation logs can be turned off with `invocation_logs = false` [CF-W-LOGS].
- Maximum retention 7 days [CF-W-LOGS].

Design consequence reported, not judged: any identifier placed in a URL path, query string or log line is stored in a location the customer cannot choose on a non-Enterprise plan.

### 1.5 Workers KV

- "It stores data in a small number of centralized data centers, then caches that data in Cloudflare's data centers after access." The central locations are not named [CF-KV].
- "Jurisdictional Restrictions (storage) for Workers KV pairs is not supported today." Regional Services: not supported [CF-DLS-COMPAT].
- Values are encrypted at rest with Cloudflare-managed keys [CF-KV-SEC].

### 1.6 R2

- Default is automatic: "the closest available region to the create bucket request". Hints: `wnam`, `enam`, `weur`, `eeur`, `apac`, `oc`; "Location Hints are a best effort and not a guarantee" [CF-R2-LOC].
- Jurisdictions `eu`, `us`, `fedramp`: "Jurisdictional Restrictions guarantee objects in a bucket are stored within a specific jurisdiction." Cannot be changed after creation [CF-R2-LOC].
- No Thailand option.

### 1.7 Cloudflare Access / Zero Trust logs

- Customer Metadata Boundary "supports these two regions only [EU, US]; by default no boundary is applied and logs may be stored in Cloudflare's core data centers globally" [CF-DLS-CMB].
- Processing region for the Access team domain (`<team>.cloudflareaccess.com`, where users authenticate) is available only for "FedRAMP Moderate Compliant (Domestic)" [CF-DLS-ZT].
- Retention on the Free plan: Access logs 24 hours; admin logs 18 months [CF-ZT-LOGS].
- The DPA lists, as personal data Cloudflare processes for Zero Trust, "Cloudflare Zero Trust end user names and email addresses" [CF-DPA, Annex 1].

### 1.8 Where Cloudflare says customer data goes in general

- Privacy Policy: "We primarily store your information in the United States and the European Economic Area." [CF-PRIVACY §7]
- Sub-processor list (last updated 1 October 2025) [CF-SUBPROC]:
  - Google LLC: "Cloudflare Developer Platform, Cloudflare Zero Trust and AI Gateway"; locations "European Economic Area, United States, Australia, India".
  - Oracle America, Inc.: "Cloudflare Developer Platform and Cache Reserve"; locations "United States, European Economic Area, UK, Japan, Australia, Canada, Singapore".
  - Cloudflare group companies in 17 countries "may be sub-processors because employees of those affiliates may need to provide account and engineering support". Thailand is not among them; Singapore and Malaysia are.
- The list does not say which Developer Platform products (D1, KV, R2, Workers Logs) use which sub-processor.

---

## 2. Cloudflare's contractual position

### 2.1 Roles

Data Processing Addendum, "Version 6.4, effective April 3, 2026" [CF-DPA]:

- Clause 2.3: "the parties acknowledge and agree that the Customer is the Controller (or a Processor processing Personal Data on behalf of a third-party Controller), and Cloudflare is a Processor (or sub-Processor, as applicable)."
- Clause 2.2: "As between the parties, the Customer shall have sole responsibility for the accuracy, quality, and legality of Personal Data and the means by which the Customer acquired Personal Data."
- Clause 3.1(a): Cloudflare shall "only process Personal Data for the limited and specified business purpose of providing the Services and in accordance with ... the Customer's written instructions as set out in the Main Agreement and this DPA".
- Clause 3.1(e): Cloudflare shall "without undue delay notify the Customer upon becoming aware of any breach of security". No hour count is given.
- Clause 3.1(i): on termination, "at the choice of Customer, delete or return all Personal Data".
- Annex 1 on sensitive data: content "may include special categories of data, the extent of which is determined and controlled by the Customer in its sole discretion ... Any such special categories of data shall be protected by applying the security measures described in Annex 2." Health data is named among the examples.

### 2.2 Does the DPA apply to free-plan self-serve customers?

Two texts bear on this and they are not worded the same way.

- The DPA's opening: the customer has "entered into an Enterprise Subscription Agreement, Self-Serve Subscription Agreement or other written or electronic agreement for the Services ... This Data Processing Addendum ... forms part of the Main Agreement." It applies "where Cloudflare processes Personal Data as a Processor ... and such Personal Data is subject to Applicable Data Protection Laws", defined as "all laws and regulations that are applicable to the processing of Personal Data under the Main Agreement, including European Data Protection Laws and the United States Data Protection Laws" [CF-DPA]. No carve-out for free plans was found in the DPA text.
- The Self-Serve Subscription Agreement (last updated 12 September 2025), clause 6.1: "If Customer Content includes the personal data of European data subjects as those terms are defined by EU and UK Data Protection Laws and all data defined as 'personal information' under the California Consumer Privacy Act ('CCPA') (collectively, 'Personal Data'), then Cloudflare is a data processor or sub-processor, as applicable, and Cloudflare will handle such Personal Data in compliance with Cloudflare's Data Processing Addendum ..., which is hereby incorporated by reference into this Agreement." [CF-SSA]

Neither text mentions Thailand or the PDPA. Whether clause 6.1 brings Thai personal data under the DPA is not answered by the documents.

Other Self-Serve terms relevant to a free plan [CF-SSA]:

- Clause 2.6: "We will have no liability for any harm or damage arising out of or in connection with any Free Services." Cloudflare may also end a free service "in our sole discretion".
- Clause 2.2.1(i): the customer will not "use the Services to store or transmit any 'protected health information' as that term is defined in 45 C.F.R. 160.103 without Cloudflare's written consent". The definition cited is a United States regulation.
- Clause 13: "This Agreement will be governed by the laws of the State of California"; disputes go to binding arbitration seated in San Francisco.
- Customer Content "and its transfer must not violate any applicable local, state, federal and international laws and regulations", and the customer is "solely responsible for the consequences of using, disclosing, storing, transferring or transmitting Customer Content".

### 2.3 Cross-border transfer and sub-processors

- DPA clause 4.3: "The Customer grants a general written authorization" for Cloudflare group companies and "third party data center operators, and business, engineering and customer support providers" to act as sub-processors. Clause 4.4: new sub-processors are listed "at least thirty (30) days" ahead; the customer has ten days to object [CF-DPA].
- DPA clause 6 covers transfers out of the EEA, Switzerland and the UK only (EU standard contractual clauses, UK addendum, Data Privacy Framework) [CF-DPA].
- DPA clause 7.1 covers other countries: services "may require Cloudflare (and its sub-Processors) to process certain Personal Data protected by the national data protection laws of one or more jurisdictions from which the Personal Data originate ... in other jurisdictions". Cloudflare "is certified to the Global PRP System". Clause 7.2 relies on that certification only where "the Originating Country recognizes the Global PRP System as a lawful mechanism". Otherwise (clause 7.3) Cloudflare "will not participate in ... any transfers of Personal Data from the Originating Country to the Recipient Country unless such transfer is made in full compliance with Applicable Data Protection Laws, including the Applicable Data Protection Laws of the Originating Country." [CF-DPA]
- Government requests: clause 8 commits Cloudflare to notify the customer "unless such notification is legally prohibited" and to redirect the requester to the customer [CF-DPA].

The DPA does not offer the ASEAN Model Contractual Clauses, and does not extend the EU standard contractual clauses to non-European exporters.

### 2.4 Data Localization Suite

- "Enterprise-only paid add-on" [CF-DLS]. "Regional Services is an Enterprise add-on. Contact your account team to confirm your account has the required entitlements." [CF-DLS-RS]
- Three parts: Regional Services (where HTTPS is decrypted and Workers run), Customer Metadata Boundary (where logs are stored), Geo Key Manager (where TLS private keys are held) [CF-DLS].
- Regions [CF-DLS-REGIONS]:
  - Customer Metadata Boundary: European Union or United States only.
  - Regional Services managed regions in Asia-Pacific: Australia, Hong Kong, India, Japan (and ISMAP), Singapore, South Korea, Taiwan. **Thailand is not listed.** Singapore is the only South-East Asian entry.
  - Custom regions exist "through your account team", but not for Regional Hostnames, the mechanism documented for Workers custom domains [CF-DLS-REGIONS], [CF-DLS-WORKERS].
- D1 and R2 jurisdictions (`eu`, `us`) are documented on the product pages without a stated plan requirement [CF-D1-LOC], [CF-R2-LOC]; FedRAMP in R2 is for Enterprise customers.

---

## 3. Thai law and public-sector rules

### 3.1 Personal Data Protection Act B.E. 2562 (2019)

Source: PDPC's English translation, marked unofficial [TH-PDPA-EN]; Thai text at [TH-PDPA-TH].

**Section 26 (sensitive data, includes "health data").** Collection "is prohibited, without the explicit consent from the data subject, except where" one of the listed grounds applies. Those include s.26(5)(a) "necessary for compliance with a law to achieve the purposes with respect to ... the provision of health or social care, medical treatment, the management of health or social care systems and services", and s.26(5)(b) "public interest in public health", with "suitable and specific measures to safeguard the rights and freedom of the data subject". Applies to every data controller.

**Section 28 (transfer abroad by a controller).** "In the event that the Data Controller sends or transfers the Personal Data to a foreign country, the destination country or international organization that receives such Personal Data shall have adequate data protection standard, and shall be carried out in accordance with the rules for the protection of Personal Data as prescribed by the Committee in section 16(5), except in the following circumstances:"

1. "where it is for compliance with the law";
2. "where the consent of the data subject has been obtained, provided that the data subject has been informed of the inadequate Personal Data protection standards of the destination country";
3. necessary for a contract to which the data subject is party;
4. "compliance with a contract between the Data Controller, and other Persons or juristic persons for the interests of the data subject";
5. "to prevent or suppress a danger to the life, body, or health of the data subject or other Persons, when the data subject is incapable of giving the consent at such time";
6. "necessary for carrying out the activities in relation to substantial public interest".

Section 28 itself draws no distinction between ordinary and sensitive data.

**Section 29.** Paragraph one exempts transfers inside a corporate group under a policy "reviewed and certified by the Office". Paragraph three: "In the absent of a decision by the Committee in accordance with section 28, or the Personal Data protection policy referred in paragraph one, the Data Controller or the Data Processor may send or transfer the Personal Data to a foreign country in exemption to compliance with section 28, if the Data Controller or the Data Processor provides suitable protection measures which enable the enforcement of the data subject's rights, including effective legal remedial measures according to the rules and methods as prescribed and announced by the Committee."

**Sections 37 and 40.** The controller must "provide appropriate security measures" meeting the Committee's minimum standard (s.37(1)) and, where data is given to others, "take action to prevent such person from using or disclosing such Personal Data unlawfully" (s.37(2)). Under s.40 the controller "shall prepare an agreement between the parties to control the activities carried out by the Data Processor".

**Section 4** lists bodies outside the Act (state security, courts, legislature and others). Public health bodies are not in that list.

### 3.2 PDPC notifications on cross-border transfer (B.E. 2566 / 2023)

Both were published in the Royal Gazette, vol. 140, special part 323 Ngor, 25 December 2023 [TH-N28-TH], [TH-N29-TH], and "shall come into effect after the lapse of a period of ninety days from the date of its publication" [TH-N28-EN], [TH-N29-EN]. By the author's count that is 24 March 2024.

**Definition shared by both notifications** [TH-N28-EN cl.3], [TH-N29-EN cl.3]. "Sending or transferring personal data" means sending to a recipient, but:

> "it does not include the transmission and reception of personal data in the form of an intermediary in data transit between computer systems or networks, or data storage in temporary or permanent formats that do not allow external individuals to access the aforementioned personal data, except for the data controller or data processor as the sender of personal data, or personnel, employees, or contractors of the data controller of personal data or data processors of such personal data. For example, in the case of sending data across international networks or sending data through the systems of a cloud computing service provider, which does not involve any individuals other than the data controller or data processors of such personal data, or personnel, employees, or contractors accessing the personal data due to technical measures or legal conditions."

"Cloud Computing Service Provider" is defined to include PaaS, "Data Storage as a Service" and "Serverless Computing Service, or Function-as-a-Service".

The notifications do not say what counts as "technical measures or legal conditions" sufficient to keep the provider's people from "accessing" the data. Cloudflare's documentation states that D1 and KV encryption keys "are managed by Cloudflare" [CF-D1-SEC], [CF-KV-SEC].

**Section 28 notification** [TH-N28-EN]:

- Clause 4 restates section 28 and its six exceptions.
- Clause 5: adequacy is judged on whether the destination has "legal measures or mechanisms for personal data protection that align with the personal data protection laws of Thailand" and "authorities or organizations with the duty and power to enforce" them.
- Clause 6: the Committee "may consider and adjudicate on a case-by-case basis or establish a list of destination countries ... deemed to have adequate personal data protection standards". A controller may ask the Office to put a question to the Committee.
- No adequacy list or decision appears among the roughly 30 Committee notifications listed on the PDPC site on the read date [TH-PDPC-LIST]. Absence from that list is not proof that none exists.

**Section 29 notification** [TH-N29-EN]:

- Clause 8: without an adequacy decision or certified group policy, transfer is allowed "provided that appropriate safeguards are implemented, which can be enforced by data subject rights and shall include legally effective remedies". Forms: (1) contractual clauses; (2) "Certification ... in accordance with recognized standards"; (3) legally binding instruments between Thai and foreign state agencies.
- Clause 10(1): bespoke clauses must cover, among other things, a processor-recipient acting "strictly according to the instructions" of the sender, return or deletion with written confirmation, and breach notice "without undue delay and within seventy-two hours".
- Clause 10(2): or use a model set: "(a) ASEAN Model Contractual Clauses for Cross Border Data Flows; (b) Standard Contractual Clauses for the Transfer of Personal Data to Third Countries as issued under ... Regulation (EU) 2016/679"; (c) others the Committee prescribes.
- Clause 11 lists what such clauses must contain; clause 12 allows non-substantive changes.
- Clause 14: recognised certification "shall be determined by the Committee". No notification naming a recognised certification (for example Global CBPR/PRP) appears in the PDPC list read [TH-PDPC-LIST].

Applies to: any data controller, and for section 29 any data processor, in Thailand.

### 3.3 Other PDPC notifications that bear on the project

- **Security measures of data controllers B.E. 2565** (Gazette vol. 139, special part 140 Ngor, 20 June 2022) [TH-SEC65]. Clause 4 sets minimum organisational and technical measures: access control with identity proofing and authentication, least privilege, user access management, and "audit trails". Clause 6: when making a processor agreement, the controller is to require the processor to keep security measures at least to the clause 4 standard and to report breaches (author's translation of "ให้ผู้ควบคุมข้อมูลส่วนบุคคลพิจารณากำหนดให้ผู้ประมวลผลข้อมูลส่วนบุคคลจัดให้มีมาตรการรักษาความมั่นคงปลอดภัยที่เหมาะสม ... รวมทั้งแจ้งให้ผู้ควบคุมข้อมูลส่วนบุคคลทราบถึงเหตุการละเมิดข้อมูลส่วนบุคคลที่เกิดขึ้น"). Applies to all data controllers.
- **State agencies that must appoint a data protection officer.** The B.E. 2566 list includes, under the Ministry of Public Health, the Office of the Permanent Secretary ("สำนักงานปลัดกระทรวง") and five departments [TH-DPO66]. The No. 2 notification B.E. 2568 (Gazette 9 October 2025) adds "จังหวัด" (provinces), provincial administrative organisations, city municipalities and Pattaya [TH-DPO68]. Neither names district-level offices; which listed body a district public health office belongs to is not stated.

### 3.4 National Health Act B.E. 2550 (2007), section 7

Text as published by the National Health Commission Office [TH-NHA7]:

> "ข้อมูลด้านสุขภาพของบุคคล เป็นความลับส่วนบุคคล ผู้ใดจะนำไปเปิดเผยในประการที่น่าจะทำให้บุคคลนั้นเสียหายไม่ได้ เว้นแต่การเปิดเผยนั้นเป็นไปตามความประสงค์ของบุคคลนั้นโดยตรง หรือมีกฎหมายเฉพาะบัญญัติให้ต้องเปิดเผย แต่ไม่ว่ากรณีใดๆ ผู้ใดจะอาศัยอำนาจหรือสิทธิตามกฎหมายว่าด้วยข้อมูลข่าวสารของราชการหรือกฎหมายอื่นเพื่อขอเอกสารเกี่ยวกับข้อมูลด้านสุขภาพของบุคคลที่ไม่ใช่ของตนไม่ได้"

Author's translation: a person's health information is personal and confidential; no one may disclose it in a way likely to cause that person damage, unless the disclosure follows that person's direct wish or a specific law requires disclosure; and in no case may anyone use the official information law or another law to request documents about another person's health information.

Applies to "ผู้ใด" (anyone). The section speaks of disclosure; it says nothing on storage location or processors. The Royal Gazette text of the Act was not loaded; the wording above is the NHCO's reproduction.

### 3.5 Cybersecurity Act B.E. 2562 (2019) and the cloud security standard

**The Act** [TH-CSA]:

- Section 3 defines "หน่วยงานของรัฐ" (state agency) as "ราชการส่วนกลาง ราชการส่วนภูมิภาค ราชการส่วนท้องถิ่น รัฐวิสาหกิจ ..." (central, regional and local administration, state enterprises and others).
- Section 44 requires state agencies, regulators and critical information infrastructure organisations to prepare a cybersecurity code of practice and standards framework for their own organisation.
- Section 49 lets the Committee designate critical information infrastructure in listed fields, including "(๗) ด้านสาธารณสุข" (public health). Whether a given registry is designated was not checked.

**National Cyber Security Committee notification on cloud security standards B.E. 2567** (Gazette vol. 141, special part 248 Ngor, 10 September 2024) [TH-NCSC-CLOUD]:

- Clause 2: in force "เมื่อพ้นกำหนดสองปีนับแต่วันประกาศในราชกิจจานุเบกษา" (two years after publication). By the author's count that is September 2026.
- Scope: "มาตรฐานฉบับนี้ใช้บังคับกับหน่วยงานของรัฐ หน่วยงานควบคุมหรือกำกับดูแล และหน่วยงานโครงสร้างพื้นฐานสำคัญทางสารสนเทศ ... รวมถึงผู้ให้บริการคลาวด์กับหน่วยงานดังกล่าวข้างต้นด้วย" (applies to state agencies, regulators and critical infrastructure organisations, and to cloud providers serving them).
- Clause 4: an agency "ที่ใช้บริการคลาวด์สาธารณะ" (using public cloud) must follow the standard according to the impact level of its data or system under the Committee's B.E. 2566 categorisation standard.
- Clause 5: "กรณีเป็นข้อมูลส่วนบุคคล ให้จัดระดับผลกระทบด้านการรักษาความลับระดับกลางเป็นอย่างน้อย" (for personal data, the confidentiality impact level is at least moderate).
- Clause 6: the agency sends a summary report to the Office within thirty days of completing implementation.
- Annex, table in section 4 (minimum requirements by impact level):

  | Impact level | Part 2 clauses that apply | Check on the agency (cloud customer) | Check on the provider |
  | --- | --- | --- | --- |
  | Low | 5.2.1–5.2.4, 5.2.8, 5.2.9 | Self-assessment, sent to the Office | Certify Body audit; at least ISO/IEC 27001 and CSA STAR Level 1 |
  | Moderate | 5.2.1–5.2.4, 5.2.7–5.2.10 | Attestation by the regulator, or a Certify Body, on a 3-year cycle | Certify Body audit; at least CSA STAR Level 2 and ISO/IEC 27701 |
  | High | all | Certify Body, 3-year cycle | Certify Body; ISO/IEC 27017, or CSA STAR Level 2 with ISO/IEC 27018 and 27701 |

- Annex clause 5.2.5.1 "ตำแหน่งของศูนย์ข้อมูล (Data Center Location)": the cloud customer "ต้องใช้ศูนย์ข้อมูลหลักในประเทศไทย (Data Localization)" (must use a primary data centre in Thailand); the provider must have its primary data centre in Thailand and a backup in Thailand or nearby in South-East Asia, "รวมถึงสิงคโปร์และเขตปกครองพิเศษฮ่องกง" (including Singapore and Hong Kong SAR). **Clause 5.2.5 is in the list for high impact only**, per the table above.
- The annex's cryptography section (the section just before 5.2.5; numbered 5.2.4 by inference from the heading order, which would make it apply at every level) includes: "ผู้ใช้บริการคลาวด์ต้องไม่อนุญาตให้ผู้ให้บริการคลาวด์จัดเก็บและจัดการกุญแจสำหรับการเข้ารหัส เมื่อผู้ใช้บริการคลาวด์ใช้กุญแจเข้ารหัสของตนเอง" (the customer must not let the provider store and manage encryption keys when the customer uses its own keys). Only this fragment of the section was read, from a page image.

Read method: the Gazette PDF's Thai text does not extract; the notification body, scope, table and clause 5.2.5.1 were read from page images and partial text. The remaining annex clauses were not read in full.

### 3.6 Digital Government Development Agency (DGA / สพร.) cloud framework

Status: **draft**. The newest primary text found is a draft "ประกาศคณะกรรมการพัฒนารัฐบาลดิจิทัล เรื่อง กรอบแนวทางการบริหารจัดการคลาวด์ภาครัฐ" posted for comment in January 2026, with the committee resolution number and date left blank [TH-DGA-DRAFT], [TH-DGA-CONSULT]. DGA's companion drafts carry the banner "ห้ามใช้หรือยึดร่างนี้เป็นมาตรฐาน" (do not use this draft as a standard) [TH-DGA-USAGE]. Whether it has since been published in the Royal Gazette was not confirmed.

What the draft says [TH-DGA-DRAFT]:

- Applies to "หน่วยงานของรัฐ", defined to include "ราชการส่วนภูมิภาค" (regional administration).
- Clause 2: in force from 1 October B.E. 2570 (2027), except Chapter 2 (standards-making), which is in force on publication.
- Clause 5(1): agencies must classify data in five levels (Public, Internal, Confidential, Secret, Top Secret) and three types (Official, Protected, Highly Protected).
- Clause 5(2): public cloud for Official data; "คลาวด์สาธารณะที่มีการเพิ่มมาตรการคุ้มครองข้อมูล" (public cloud with added protection) for Protected data; sovereign cloud for Highly Protected data. Agencies must use providers on DGA's assessed list.
- Clause 5(4): "ให้หน่วยงานของรัฐพิจารณาเลือกใช้คลาวด์จากผู้ให้บริการคลาวด์ ที่มีศูนย์ข้อมูลและมีการจัดเก็บข้อมูล อยู่ภายในราชอาณาจักรไทยเป็นหลัก เว้นแต่มีเหตุจำเป็นต้องใช้คลาวด์ที่จัดเก็บข้อมูลนอกราชอาณาจักร ทั้งนี้ ให้เป็นดุลยพินิจของหัวหน้าหน่วยงานของรัฐ โดยในกรณีที่ต้องใช้คลาวด์ที่จัดเก็บข้อมูลนอกราชอาณาจักร ต้องมีการกำกับดูแลให้สิทธิความเป็นเจ้าของ และอำนาจการควบคุม และการบริหารจัดการข้อมูล ยังคงอยู่ภายใต้บังคับของกฎหมายไทยอย่างเคร่งครัด". Author's translation: agencies are to choose providers whose data centres and storage are in Thailand as the main rule, unless there is a need to use cloud that stores data abroad, at the discretion of the head of the agency; in that case ownership, control and management of the data must remain strictly under Thai law.
- Clause 5(5): an agency that cannot comply may apply for a case-by-case exemption.
- Clause 10: procurement is centralised "ผ่านระบบบริการคลาวด์กลางภาครัฐ (... GDCC) เป็นลำดับแรก" (through GDCC first).

DGA's focus-group deck of 24 December 2025 [TH-DGA-DECK] gives examples: level 3 Confidential includes "ข้อมูลประวัติการรักษาพยาบาล" (medical treatment history); level 4 Secret includes "ข้อมูลประวัติการรักษาพยาบาลของประชาชนจำนวนมาก" (medical history of a large number of people). Both are Protected Data, recommended service "Public Cloud (with enhanced security e.g. VPC)", data location "ควรอยู่ในประเทศไทย (ให้หัวหน้าส่วนราชการพิจารณาความจำเป็นและความเหมาะสม)" (should be in Thailand; the head of the agency considers necessity and suitability). Its note 1 says this refers to "Data-at-Rest", not data in transit or being processed. The deck also records that the Digital Government Development Committee approved, on 21 July 2025, using sovereign cloud for Secret and Top Secret data. A deck is not a legal instrument.

### 3.7 Government Data Center and Cloud service (GDCC)

`gdcc.onde.go.th` refused connections on the read date, so GDCC's own eligibility rules, data-centre locations and service terms were **not read**. From DGA's primary documents only: GDCC is the government's central cloud and the draft framework makes it the first procurement choice (3.6). The deck adds that where GDCC is insufficient or lacks the needed service, an agency may be approved to procure its own [TH-DGA-DECK].

### 3.8 Ministry of Public Health

- **MOPH personal data protection guideline, No. 1, June B.E. 2565** (document code P-IT-SP-03.01 Rev.00), copy hosted by a provincial health office [TH-MOPH-PDPA]. Applies to the nine department-level units under the Permanent Secretary, including the Office of the Permanent Secretary, and to "บุคคลภายนอกผู้ซึ่งปฏิบัติงานให้" (outside persons working for) them. Part 6, on transfer abroad: MOPH units will disclose personal data to recipients abroad "เฉพาะกรณีที่กฎหมายคุ้มครองข้อมูลส่วนบุคคลกำหนดให้ทำได้เท่านั้น" (only where personal data protection law permits), and may do so "โดยเข้าทำข้อสัญญามาตรฐานหรือใช้กลไกอื่น" (by entering standard contractual clauses or another mechanism). Part 3 says data is kept confidential under MOPH's data-classification standard; that standard was not found.
- **MOPH notification on information security policy and practice B.E. 2565**, copy hosted by a provincial health office, date line blank [TH-MOPH-SEC]. Addressed to "เจ้าหน้าที่ทุกระดับในหน่วยงานสังกัดกระทรวงสาธารณสุข" (staff at every level in units under MOPH). It contains no occurrence of "คลาวด์" or "cloud" and no clause on data location. Chapter 8 (services from outside organisations) requires a risk assessment before outside access, formal permission "จากหัวหน้าหน่วยงานหรือผู้ดูแลระบบที่ได้รับมอบหมาย" (from the head of the unit or assigned administrator), a confidentiality agreement before service starts, and a contract covering service level, responsibilities and confidentiality. Whether this is the current signed version was not confirmed.
- **MOPH Regulation on protection and management of personal health information B.E. 2561.** Neither the Gazette copy nor the MOPH copy would load (HTTP 403 and 404). Not read. See "Could not confirm".

---

## 4. Current limits that constrain design

### 4.1 Workers [CF-W-LIMITS], [CF-W-PRICING]

| Item | Workers Free | Workers Paid ($5 USD/month minimum) |
| --- | --- | --- |
| Requests | 100,000/day, reset at midnight UTC | No limit; 10 million/month included, then $0.30 per million |
| CPU time per HTTP request | 10 ms | 5 min maximum (default 30 s) |
| CPU time per Cron Trigger | 10 ms | 5 min (default 30 s) for intervals under 1 hour; 15 min for 1 hour or more |
| Subrequests per invocation | 50 | 10,000 (configurable up to 10 million) |
| Subrequests to internal services | 1,000 | Matches configured limit |
| Cron Triggers per account | 5 | 1,000 |
| Memory per isolate | 128 MB | 128 MB |
| Simultaneous outgoing connections | 6 | 6 |
| Workers per account | 100 | 500 |
| Environment variables per Worker | 64 | 128 |
| Log data per request | 256 KB | 256 KB |

- Over the daily request limit, Cloudflare "returns Error 1027"; routes can be set to fail open (bypass the Worker) or fail closed [CF-W-LIMITS].
- Cron Triggers "execute on UTC time" [CF-W-CRON].
- "The average Worker uses approximately 2.2 ms per request. Heavier workloads that handle authentication, server-side rendering, or parse large payloads typically use 10-20 ms." [CF-W-LIMITS]
- Waiting on D1 or `fetch()` "does not count toward CPU time" [CF-W-LIMITS].

### 4.2 D1 [CF-D1-LIMITS], [CF-D1-PRICING]

| Item | Free | Workers Paid |
| --- | --- | --- |
| Databases per account | 10 | 100,000 included (max 1,000,000) |
| Maximum database size | 500 MB | 10 GB (cannot be raised) |
| Maximum storage per account | 5 GB | 1 TB (first 5 GB included, then $0.75/GB-month) |
| Rows read | 5 million/day | 25 billion/month included |
| Rows written | 100,000/day | 50 million/month included |
| Time Travel window | 7 days | 30 days |
| Queries per Worker invocation | 50 | 1,000 |

Same on both plans: 30 s maximum query duration; 100 KB SQL statement; 100 bound parameters per query; 100 columns per table; 2 MB maximum row, string or BLOB; 50 MB query result; 6 simultaneous connections per invocation; 10 Time Travel restores per 10 minutes.

- A `db.batch()` "counts as a single query" against the per-invocation limit [CF-D1-LIMITS].
- On Free, when daily limits are hit "you will not be able to run queries against D1"; daily limits "reset at 00:00 UTC" [CF-D1-PRICING].
- An index adds a written row per write to the indexed column; a full table scan counts every row scanned as read [CF-D1-PRICING].
- "Each individual D1 database is inherently single-threaded, and processes queries one at a time." [CF-D1-LIMITS]
- The two pages differ on the Free per-invocation figure for D1 calls: D1 says 50 queries; Workers says 50 subrequests and 1,000 "subrequests to internal services". Not reconciled by the text.

### 4.3 Cloudflare Access / Zero Trust Free

- Free plan: "$0 forever", "50 user limit", "Best for teams under 50 users or enterprise proof-of-concept tests"; standard log retention "up to 24 hours"; support by community forum and Discord [CF-ZT-PLANS]. These values were read from the plan page's data file because the page renders client-side.
- A seat is consumed by "any Cloudflare Access authentication event". "A user who authenticates will hold their seat until you remove the user from your account." When seats run out, "additional users who attempt to log in are blocked". Service tokens do not consume seats [CF-ZT-SEATS].
- Identity methods, all shown as included on Free ("Authenticate via enterprise and social IdPs, including multiple IdPs concurrently. Can also use generic SAML and OIDC connectors") [CF-ZT-PLANS]:
  - Cloudflare identity provider: the default for new organisations [CF-ZT-IDP].
  - One-time PIN: "Cloudflare Access can send a one-time PIN (OTP) to approved email addresses as an alternative to integrating an identity provider." "OTP is no longer added automatically, but you can set it up at any time" [CF-ZT-OTP].
  - Google: "without a Google Workspace account"; "any user with a Google account" may log in if policy allows [CF-ZT-GOOGLE].
  - Also documented: Google Workspace, Microsoft Entra ID, GitHub, Facebook, LinkedIn, Okta, generic OIDC, generic SAML, passkeys and others [CF-ZT-IDP].
- Not on Free or Pay-as-you-go: mTLS authentication, Logpush, PII redaction in logs [CF-ZT-PLANS].
- Account limits: 500 Access applications, 50 identity providers, 50 service tokens [CF-ZT-LIMITS].

---

## Open points for the legal/PDPA officer

1. **Is hosting on Cloudflare a "sending or transferring" at all?** The notifications exclude cloud storage that no one but the sender's side can access "due to technical measures or legal conditions". Cloudflare holds the encryption keys and its DPA authorises group companies and named sub-processors in several countries to process data for support and engineering. Which side of the definition this falls on is undecided in the sources.
2. **If it is a transfer, which route?** Adequacy (no list found), a section 28 exception (for example explicit informed consent, or "substantial public interest"), or section 29 "appropriate safeguards". Cloudflare's published DPA does not contain the ASEAN clauses or apply the EU clauses to a Thai exporter; a self-serve account has no negotiated contract.
3. **Does Cloudflare's DPA bind Cloudflare for Thai data on a self-serve or free account?** The DPA's definitions are broad; the Self-Serve agreement's incorporation clause is worded for EU/UK and Californian data. The free-plan liability exclusion and Californian governing law also need weighing against PDPA s.37, s.40 and the clause 10(1)(e) requirement of "legal remedies to the data subject".
4. **Section 26 basis.** Which ground supports collecting health and disability data, and does that ground extend to processing by a foreign processor?
5. **"Protected health information" clause.** Whether the US-defined term in the Self-Serve agreement reaches this data, and whether Cloudflare's written consent is needed.
6. **Impact level under the cybersecurity standard.** The agency must rate the data under the B.E. 2566 categorisation standard. Personal data is at least moderate. A high rating triggers the primary-data-centre-in-Thailand clause. At moderate, the agency needs attestation and the provider needs CSA STAR Level 2 and ISO/IEC 27701 verified by a Certify Body; whether Cloudflare holds these in the required form was not checked.
7. **Is the office within scope of the cybersecurity standard and the DGA framework?** Both define state agency to include regional administration. Whether a district public health office is itself the "agency", or acts under the province or the Office of the Permanent Secretary, decides who rates, who signs and who reports.
8. **DGA framework status.** If promulgated as drafted, storage abroad is a decision for the head of the agency with Thai law retaining control over the data, and GDCC is the first choice. Who is "หัวหน้าหน่วยงานของรัฐ" for this office, and whether to treat the draft as policy now.
9. **National Health Act s.7.** Whether placing health information with a foreign processor is a "disclosure ... likely to cause damage", given that the section addresses disclosure and is silent on processors.
10. **MOPH internal rules.** Chapter 8 of the MOPH security policy requires permission from the head of the unit and a confidentiality agreement with outside providers. A click-through agreement may or may not satisfy that. The B.E. 2561 health-information regulation still needs to be read.
11. **Residual data outside D1.** Even with every design precaution, account-holder emails in Access, request metadata, and anything logged go to locations the customer cannot choose without an Enterprise contract. Whether that residue is personal data of registry subjects or only of staff.
12. **Who is controller and who is DPO.** Provinces and the MOPH Office of the Permanent Secretary must have a DPO; the district office is not named.

## Could not confirm

- **MOPH Regulation on protection and management of personal health information B.E. 2561** — UNCONFIRMED. Primary copies returned HTTP 403 (`ratchakitcha.soc.go.th/DATA/PDF/2561/E/124/1.PDF`) and 404 (`ops.moph.go.th`). Its existence and Gazette reference (vol. 135, special part 124 Ngor, 31 May 2018) were seen only in a search-engine index. Content, current status and any clause on electronic storage were not read.
- **GDCC eligibility, location and terms** — UNCONFIRMED. `gdcc.onde.go.th` refused connections.
- **Whether the DGA cloud framework and its standards have been promulgated** — UNCONFIRMED. Only drafts were found; DGA's standards index is rendered client-side and could be read only in part.
- **Whether the PDPC has issued any adequacy decision, recognised certification, or model-clause publication under the section 28/29 notifications** — not found in the PDPC notification list; absence not proven. Office-level announcements and guidelines were not searched.
- **Whether the PDPA has been amended since 2019** — the PDPC law page lists only the 2019 Act; no further check was made.
- **Royal Gazette originals of the PDPA and the National Health Act** — the old Gazette path returns 403. The PDPA was read from the PDPC's own Thai and English copies; National Health Act s.7 from the NHCO page.
- **NCSC categorisation standard B.E. 2566** (how to rate impact level) — not read.
- **Full annex of the NCSC cloud standard** — only the scope, the requirements table and clause 5.2.5.1 were read; the text layer of the Gazette PDF is not extractable.
- **Authenticity and currency of the two MOPH documents** — both copies come from provincial health office sites under `moph.go.th`; the security policy copy has a blank date line.
- **Which countries make up D1's `apac`, and KV's "centralized data centers"** — not stated in Cloudflare documentation.
- **Where D1 Time Travel history is stored** — not stated beyond the jurisdiction sentence.
- **Whether Cloudflare's certifications meet the NCSC table** (CSA STAR level, ISO/IEC 27701, Thai Certify Body audit) — the Trust Hub was not reviewed for this.
- **Whether a D1 jurisdiction or Workers Free limits differ for accounts billed in Thailand** — nothing found either way.
- **Cloudflare plan and limit figures** are as published on the read date; several pages were modified within the previous week (Workers pricing 3 December 2026; Zero Trust seat and identity pages 7 December 2026).

---

## Sources

All read 2026-12-08.

### Cloudflare

| ID | Page | URL |
| --- | --- | --- |
| CF-D1-LOC | D1 · Data location | https://developers.cloudflare.com/d1/configuration/data-location/ |
| CF-D1-TT | D1 · Time Travel and backups | https://developers.cloudflare.com/d1/reference/time-travel/ |
| CF-D1-SEC | D1 · Data security | https://developers.cloudflare.com/d1/reference/data-security/ |
| CF-D1-LIMITS | D1 · Limits | https://developers.cloudflare.com/d1/platform/limits/ |
| CF-D1-PRICING | D1 · Pricing | https://developers.cloudflare.com/d1/platform/pricing/ |
| CF-W-LIMITS | Workers · Limits | https://developers.cloudflare.com/workers/platform/limits/ |
| CF-W-PRICING | Workers · Pricing | https://developers.cloudflare.com/workers/platform/pricing/ |
| CF-W-PLACEMENT | Workers · Placement | https://developers.cloudflare.com/workers/configuration/placement/ |
| CF-W-CRON | Workers · Cron Triggers | https://developers.cloudflare.com/workers/configuration/cron-triggers/ |
| CF-W-LOGS | Workers · Workers Logs | https://developers.cloudflare.com/workers/observability/logs/workers-logs/ |
| CF-KV | KV · How KV works | https://developers.cloudflare.com/kv/concepts/how-kv-works/ |
| CF-KV-SEC | KV · Data security | https://developers.cloudflare.com/kv/reference/data-security/ |
| CF-R2-LOC | R2 · Data location | https://developers.cloudflare.com/r2/reference/data-location/ |
| CF-DLS | Data Localization Suite | https://developers.cloudflare.com/data-localization/ |
| CF-DLS-RS | Regional Services | https://developers.cloudflare.com/data-localization/regional-services/ |
| CF-DLS-REGIONS | Region support | https://developers.cloudflare.com/data-localization/region-support/ |
| CF-DLS-CMB | Customer Metadata Boundary | https://developers.cloudflare.com/data-localization/metadata-boundary/ |
| CF-DLS-COMPAT | Product compatibility | https://developers.cloudflare.com/data-localization/compatibility/ |
| CF-DLS-WORKERS | Data localization · Workers | https://developers.cloudflare.com/data-localization/how-to/workers/ |
| CF-DLS-ZT | Data residency for Cloudflare One | https://developers.cloudflare.com/data-localization/how-to/zero-trust/ |
| CF-ZT-LOGS | Cloudflare One · Logs | https://developers.cloudflare.com/cloudflare-one/insights/logs/ |
| CF-ZT-LIMITS | Cloudflare One · Account limits | https://developers.cloudflare.com/cloudflare-one/account-limits/ |
| CF-ZT-SEATS | Cloudflare One · Seat management | https://developers.cloudflare.com/cloudflare-one/team-and-resources/users/seat-management/ |
| CF-ZT-IDP | Cloudflare One · Identity providers | https://developers.cloudflare.com/cloudflare-one/integrations/identity-providers/ |
| CF-ZT-OTP | One-time PIN login | https://developers.cloudflare.com/cloudflare-one/integrations/identity-providers/one-time-pin/ |
| CF-ZT-GOOGLE | Google identity provider | https://developers.cloudflare.com/cloudflare-one/integrations/identity-providers/google/ |
| CF-ZT-PLANS | Zero Trust plans and pricing (values from the page's data file `/page-data/plans/zero-trust-services/page-data.json`) | https://www.cloudflare.com/plans/zero-trust-services/ |
| CF-NETWORK | Cloudflare global network | https://www.cloudflare.com/network/ |
| CF-DPA | Data Processing Addendum v6.4, effective 3 April 2026 | https://www.cloudflare.com/cloudflare-customer-dpa/ |
| CF-SSA | Self-Serve Subscription Agreement, last updated 12 September 2025 | https://www.cloudflare.com/terms/ |
| CF-SUBPROC | Sub-processors for Cloudflare services, last updated 1 October 2025 | https://www.cloudflare.com/gdpr/subprocessors/cloudflare-services/ |
| CF-PRIVACY | Privacy Policy, effective 4 November 2025 | https://www.cloudflare.com/privacypolicy/ |

### Thailand

| ID | Document | URL |
| --- | --- | --- |
| TH-PDPA-EN | Personal Data Protection Act B.E. 2562, PDPC unofficial English translation | https://www.pdpc.or.th/wp-content/uploads/2023/12/2_Personal-Data-Protection-Act-2019.pdf (from https://www.pdpc.or.th/1561/) |
| TH-PDPA-TH | Personal Data Protection Act B.E. 2562, Thai | https://www.pdpc.or.th/wp-content/uploads/2023/12/1_Personal-Data-Protection-2562.pdf (from https://www.pdpc.or.th/1540/) |
| TH-N28-EN | PDPC notification under s.28, B.E. 2566, unofficial bilingual translation | https://www.pdpc.or.th/wp-content/uploads/2025/02/Notification-of-the-Personal-Data-Protection-Committee-Section-28.pdf (from https://www.pdpc.or.th/10533/) |
| TH-N28-TH | Same, Gazette copy | https://www.pdpc.or.th/wp-content/uploads/2024/01/M28.pdf (from https://www.pdpc.or.th/2500/) |
| TH-N29-EN | PDPC notification under s.29, B.E. 2566, unofficial bilingual translation | https://www.pdpc.or.th/wp-content/uploads/2025/02/Notification-of-the-Personal-Data-Protection-Committee-Section-29.pdf (from https://www.pdpc.or.th/10539/) |
| TH-N29-TH | Same, Gazette copy | https://www.pdpc.or.th/wp-content/uploads/2024/01/M-29.pdf (from https://www.pdpc.or.th/2507/) |
| TH-PDPC-LIST | PDPC list of Committee notifications (4 pages) | https://www.pdpc.or.th/category/pdpc-law/announce/announcement-pdpc/ |
| TH-SEC65 | PDPC notification on security measures of data controllers B.E. 2565 | https://www.pdpc.or.th/wp-content/uploads/2024/01/announcement-pdpc-05.pdf (from https://www.pdpc.or.th/2971/) |
| TH-DPO66 | PDPC notification on state agencies required to appoint a DPO B.E. 2566 | https://www.pdpc.or.th/wp-content/uploads/2023/12/announce-18072566.pdf (from https://www.pdpc.or.th/2398/) |
| TH-DPO68 | Same, No. 2, B.E. 2568 | https://www.pdpc.or.th/wp-content/uploads/2025/10/PDPC-0110256801.pdf (from https://www.pdpc.or.th/18074/) |
| TH-NHA7 | National Health Act B.E. 2550 s.7, as published by the National Health Commission Office | https://www.nationalhealth.or.th/page/statute7 |
| TH-CSA | Cybersecurity Act B.E. 2562, Royal Gazette vol. 136 part 69 Kor, 27 May 2019 | https://ratchakitcha.soc.go.th/documents/17082306.pdf |
| TH-NCSC-CLOUD | NCSC notification on cloud cybersecurity standards B.E. 2567, Royal Gazette vol. 141 special part 248 Ngor, 10 September 2024 | https://ratchakitcha.soc.go.th/documents/43184.pdf |
| TH-DGA-DRAFT | Draft Digital Government Development Committee notification on the government cloud management framework (January 2026) | https://standard.dga.or.th/wp-content/uploads/2026/01/08012569-ประกาศ_Final_DG_Announcement_Cloud-Framework_v3.pdf |
| TH-DGA-CONSULT | DGA call for comments on that draft | https://standard.dga.or.th/35221/ |
| TH-DGA-USAGE | DGA draft Cloud Usage Standard v2.0 (December 2025) | https://standard.dga.or.th/wp-content/uploads/2025/12/Draft-2569-CDV_Government_Cloud_Usage_Guideline_v2.0.pdf |
| TH-DGA-DECK | DGA focus-group deck on government cloud management standards, 24 December 2025 | https://standard.dga.or.th/wp-content/uploads/2025/12/Final_Focus-group-CSP-v1.0.pdf |
| TH-MOPH-PDPA | MOPH personal data protection guideline No. 1, June B.E. 2565 | https://nptho.moph.go.th/web/web/documents/pdpa/PDPA_moph_Guidelines.pdf |
| TH-MOPH-SEC | MOPH notification on information security policy and practice B.E. 2565 | https://uthaihealth.moph.go.th/total/data/300/policy2565.pdf |
