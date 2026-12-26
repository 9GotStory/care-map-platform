# Care Map

Domain language for Care Map, the Incident Map of the Song District Public Health Office (สสอ.สอง): a map of who lives where, opened when something happens (ADR-0046, ADR-0047, ADR-0048). The terms of what was built before that decision (the registry of vulnerable people, Flood and PM2.5) are in `docs/archive/GLOSSARY.md`, and the code that still holds those features uses them.

## Language

### People

**Source** (ต้นทาง):
The Ministry of Public Health's systems that Care Map copies from: its population system, which staff call 3 หมอ, for people, and ThaiPHC, for villages, **Service Units**, **Service Areas** and **Health Volunteers**. Care Map reads them and never writes to them. There is no third.
_Avoid_: Upstream, ThaiPHC (for both), HDC

**Population Copy** (สำเนาประชากร):
The read-only copy of everyone the **Source** lists at an address within the **Geographic Scope**, whatever **Service Unit** it states for them, updated one way from it and never edited in Care Map. Someone the source lists at an address outside the district is not copied. The **Incident Map** shows its people.
_Avoid_: Population registry, master patient index, synced data

**Population Record**:
One individual in the **Population Copy**, with the facts the **Source** states about them: name, sex, **Date of Birth**, telephone, address, **Service Unit**, **Dependency Level**, **Chronic Disease Groups** and **Three Doctors**. No screen edits it. It is permanently deleted without review once it has been **Not in Source** for a set period.
_Avoid_: Citizen row, source person, personal record

**Source Update** (การอัปเดตจากต้นทาง):
One reading of the source that renews the **Population Copy** and the master data. It changes nothing that Care Map recorded itself, and never writes to the source.
_Avoid_: Sync, scrape, import, round

**Not in Source** (ไม่พบในต้นทาง):
The condition of a **Population Record** that a reading of the **Source**'s whole list no longer found. It takes the person off the **Incident Map**. The record stays findable with the mark until it is deleted, and the mark goes when the source lists the person again. A Population Record whose address the source moves outside the **Geographic Scope** is treated the same way.
_Avoid_: Hidden, deleted, missing, inactive

**Population Count** (ยอดประชากรรายรอบ):
The totals one **Source Update** records about the **Population Copy**, including how many people became **Not in Source**, how many returned, and how many the source listed at an address outside the **Geographic Scope**. It is kept after the records it counted are gone.
_Avoid_: Snapshot, statistics table, headcount

**Incident Map** (แผนที่เมื่อเกิดเหตุ):
The map staff open when something happens, to see who lives where and plan their work. It shows the **Risk Areas**, the **Evacuation Places**, and the people of the **Population Copy** and every **Added Person** at the location of their **Dwelling**. For an area staff choose, it counts the people, the **Vulnerable Group** and the **At-Risk Group**, and lists them in **Moving Order**, with those whose house has no location said separately. It records nothing about the incident: no event, no status of anyone and no step to take.
_Avoid_: Dashboard, event map, rescue tracker, registry

**Vulnerable Group** (กลุ่มเปราะบาง):
The people whose **Dependency Level** is bed-bound or home-bound, at any age. They cannot move without help, and their houses are the first the **Incident Map** shows.
_Avoid_: Vulnerability Group (the earlier registry's term), patients, priority cases

**At-Risk Group** (กลุ่มเสี่ยง):
The elderly, aged 60 and over, and young children, aged 0 to 5, who are not in the **Vulnerable Group**. Age alone puts someone in it.
_Avoid_: Chronic patients, NCD group, vulnerable (for both groups)

**Moving Order** (ลำดับการย้าย):
The order in which the **Incident Map** lists the people of an area: bed-bound, then home-bound, then the **At-Risk Group**, then everyone else. It is a way of reading the list. Care Map does not record who was moved.
_Avoid_: Evacuation status, triage, priority score

**Added Person** (คนที่เพิ่มเอง):
Someone staff add to Care Map by hand because the **Source** does not list them in the district. There are two kinds, and each is a badge the person always carries: **Unlisted** (นอกทะเบียน), who lives in the district and whom the source does not list; and **From Outside the District** (นอกเขตอำเภอ), who is registered at an address outside the district and is staying in it. Staff choose the village where the person stays, which gives the **Service Unit** responsible, and state the name, sex, **Date of Birth**, telephone, house and **Dependency Level**; a national ID is asked for and not required. Staff of a Service Unit add someone staying in its **Service Area**, and **District Health Office Staff** anywhere in the district; whoever may add may change or remove, and nobody approves it. An Added Person is counted and listed with everyone else. When the source lists someone with the same national ID in the district, that **Population Record** takes the Added Person's place and the badge goes.
_Avoid_: Event Outsider, emergency enrollee, registrant, Not in Source

**Person** (บุคคล):
Someone the **Population Copy** lists, or an **Added Person**. Care Map gives nobody a status. In what was built before ADR-0046 a Person was someone the registry tracked under a Person ID; that meaning is in `docs/archive/GLOSSARY.md`.
_Avoid_: Patient, case, registrant, citizen row

**Person Identifier** (เอกสารระบุตัวตน):
A number from an identity document of a **Person**, kept with its type. The Thai national ID is the one the **Source** states; a person the source gives none is shown as having none, and one is never invented.
_Avoid_: id_card, ID number, เลขบัตรสมมติ

**Identifier Validation**:
Checking that a **Person Identifier** is well formed and held by no other record. One that fails is kept as the **Source** states it, shown as failing, and recognises nobody. It says nothing about whether the number belongs to this individual.
_Avoid_: Identity check, verified ID

**Masked Identifier**:
A **Person Identifier** shown with most of it hidden, revealing only the part needed to recognise it. It is how an identifier appears by default on a detail view; lists, maps and dashboards show none at all.
_Avoid_: Hidden ID, partial ID

**Identifier Reveal** (การเปิดดูเลขเต็ม):
Showing a **Person Identifier** in full to one user for a stated reason, allowed only by its own **Permission** and recorded every time.
_Avoid_: Unmask, show ID, view detail

**Identifier Search** (การค้นหาด้วยเลขระบุตัวตน):
Finding a **Person** by their complete **Person Identifier**, allowed only by its own **Permission** and recorded. There is no search on part of an identifier.
_Avoid_: ID lookup, partial search

**Date of Birth** (วันเกิด):
When a **Person** was born, as the **Source** states it: a full date, a year only, or unknown. A date is never invented to fill the gap.
_Avoid_: Age, estimated birthday

**Source Record**:
The record in the **Source** that a **Population Record** was copied from, named by its system and its identifier there, so that reading it again changes nothing.
_Avoid_: Import row, external ID

**Effective Time** (เวลาที่เกิดขึ้นจริง):
When a recorded fact actually happened, kept separately from when it was entered. Every record made in the field carries both. It defaults to the moment of entry, may be set earlier for something recorded late, and is never in the future.
_Avoid_: Timestamp (unqualified), created at, last updated

### Houses and contacts

**Dwelling** (หลังคาเรือน):
A physical place where one or more people live, with its address and its location. It is made from the address the source states: people listed at the same house number, village and subdistrict share it. Staff type an address only for an **Added Person** who stays at a house the source lists nobody at. Its location is where the house stands, set by staff with the phone at the house or by a pin on the map. A Dwelling has a location or has none. The houses of the **Vulnerable Group** and the **At-Risk Group** are the ones staff seek out, those nearest a **Risk Area** first.
_Avoid_: Household (ครัวเรือน), house row, home coordinates

**Dwelling ID**:
The one permanent identifier Care Map gives a **Dwelling**.
_Avoid_: House number (บ้านเลขที่), house ID

**Health Volunteer** (อสม.):
A village health volunteer, as the **Source** lists them: by village and **Service Unit** in ThaiPHC, and by name as the first of a **Person**'s **Three Doctors**. The same volunteer in both is recognised by their national ID, which no screen shows. Care Map shows a village's volunteers and a person's own, and records none itself.
_Avoid_: Volunteer (also used for neighbours who help informally, จิตอาสา), caregiver (ผู้ดูแล)

**Three Doctors** (3 หมอ):
The three people the source names for each person: a **Health Volunteer**, a public-health officer and a family doctor, each with a contact number.
_Avoid_: Care team, responsible staff

### Areas and places

**Risk Area** (พื้นที่เสี่ยง):
An area **District Health Office Staff** draw on the map ahead of time, anywhere in the district, where a hazard is expected: a circle, a rectangle or a shape drawn by hand, with a name, the kind of hazard and a note. They also confirm the villages it concerns, which Care Map proposes from the located houses inside it, a village having no outline; the count of everyone is the people of those villages. They change or remove it whenever they need to, and it stays until they do. A **Service Unit** draws none: it tells the **District Health Office**, outside Care Map, where its area is at risk. Every user sees every Risk Area. It says where to look, not that anything has happened.
_Avoid_: Flood zone, event area, incident, hotspot

**Temporary Area** (พื้นที่ชั่วคราว):
An area **District Health Office Staff** draw on the **Incident Map** during an incident, where no **Risk Area** was drawn, to see who is inside, confirming the villages it concerns as for a Risk Area. It is not saved. Nobody else draws one.
_Avoid_: Draft area, event, ad hoc zone

**Evacuation Place** (จุดที่ย้ายไป):
A place people are moved to, entered by **District Health Office Staff**: its name, where it stands, someone to contact and a note. One place may serve several **Risk Areas**, and every user sees every one. Care Map does not record whether it is open, full or under water.
_Avoid_: Shelter status, evacuation centre record, safe zone

**Starting Place** (จุดตั้งต้น):
The **Evacuation Place** a **Risk Area** names as the one to use first. A Risk Area has one.
_Avoid_: Primary shelter, default place

**Emergency Place** (จุดสำรองฉุกเฉิน):
An **Evacuation Place** a **Risk Area** names for when its **Starting Place** cannot be used, as when it is under water too. A Risk Area has one or more.
_Avoid_: Backup shelter, secondary place

### Service units

**Service Unit** (หน่วยบริการ):
A health facility that delivers care to **Persons**: a hospital (รพ.), a subdistrict health promoting hospital (รพ.สต.) or a community health station (สสช.).
_Avoid_: Hospital (for all of them), hosp, unit code

**District Health Office** (สำนักงานสาธารณสุขอำเภอ, สสอ.):
The body that oversees every **Service Unit** in the district. It is not a Service Unit and is never made responsible for a **Person** by default.
_Avoid_: Hospital 00588, default unit

**Primary Responsible Unit** (หน่วยบริการหลักที่รับผิดชอบ):
The **Service Unit** the source states for a **Person**. A Person has at most one, and Care Map never assigns it.
_Avoid_: Owning hospital, home unit

**Service Area** (เขตรับผิดชอบ):
The villages a **Service Unit** covers, as the source states. Staff of the unit reach the people who live there.
_Avoid_: Catchment rule, automatic assignment

### Users and access

**User Account** (บัญชีผู้ใช้):
The platform's own record of someone allowed to use it, belonging to exactly one real person and never shared. It exists only once approved, and every **Permission** is given to it explicitly; nobody creates one for themselves.
_Avoid_: Login, email account, operator

**User Account Status**:
Whether a **User Account** may be used, such as awaiting approval or suspended. A change takes effect on the user's next request. It is not the **Module Activation Status**, which also has a suspended state.
_Avoid_: Active flag, locked, Suspended (unqualified)

**User ID**:
The one permanent identifier of a **User Account**. An email address is never used in its place.
_Avoid_: Email, username, uid

**External Identity**:
A sign-in identity issued by an outside identity provider and linked to a **User Account**, kept apart from it so the provider can change. A matching email address alone never links one to an account.
_Avoid_: Google account (as the user), login email

**Sign-in Reference** (รหัสอ้างอิงการเข้าสู่ระบบ):
A short code, derived from an **External Identity** and the same every time, that the page shows someone who signed in without an approved **User Account**. They read it out to the District Health Office so that a System Administrator can create or link their account. It never links on its own: the email they give must also match.
_Avoid_: Invitation code, registration code, OTP

**Pending Sign-in**:
What the platform keeps of a sign-in that has no **User Account** yet (the **External Identity**, the email the provider sent and when it last signed in), only so that a System Administrator can bind it by its **Sign-in Reference**. It binds only for a short period after its last sign-in, which is its **Retention Trigger**; signing in again restarts the period. After that it is permanently deleted without review, one of the few kinds of data that are.
_Avoid_: Registration request, access request, pending account

**Verified Identity**:
The confirmation, for one request, that the caller has proven who they are. It says nothing about what they may do; that comes from the **User Account** and its **Permissions**.
_Avoid_: Logged-in user, session, token

**Audit Log** (บันทึกการตรวจสอบ):
The platform's record of who did what, to whose data, under what authority and with what outcome, covering both access that was granted and access that was refused. It names people and records only by reference and never holds an identifier, health data or the values that were changed; a **Module** keeps its own history of changes.
_Avoid_: Log, activity log, change history

**Operational Log**:
Technical records kept to diagnose faults. It holds no personal data, health data, credentials or anything that could lead back to a **Person**, and it is never a substitute for the **Audit Log**.
_Avoid_: Audit log, access log

**Audit Viewer**:
A user given the separate **Permission** to read the **Audit Log**. It does not come with being a **System Administrator**, and reading or exporting the Audit Log is itself recorded there.
_Avoid_: Admin, log access

**Service Unit Staff** (เจ้าหน้าที่หน่วยบริการ):
A user who works at a **Service Unit** and reaches only the people whose **Primary Responsible Unit** it is and the people living or staying in its **Service Area**, within their own permissions. In a **Risk Area** they see only those people.
_Avoid_: Viewer, hospital user

**District Health Office Staff** (เจ้าหน้าที่ สสอ.):
A user who works at the **District Health Office**. District-wide access is granted to them explicitly for an oversight duty, never implied by where they work. That access covers everyone in the **Population Copy** and the data of every **Module**, whichever unit is responsible.
_Avoid_: Supervisor, 00588 user, full-access user

**System Administrator** (ผู้ดูแลระบบ):
A user who manages accounts and settings. The role carries no access to health data by default; they may grant it, to themselves included, and every such change is recorded in the **Audit Log**.
_Avoid_: Admin (meaning sees everything), superuser

**Permission**:
What a user may do, defined along four dimensions together: the action, the organisations it covers (**Organization Scope**), the **Modules** it covers (**Module Scope**) and the fields it covers (**Field-level Access**). Nothing is allowed unless a Permission allows it.
_Avoid_: Role (as the whole answer), access level

**Organization Scope**:
The part of a **Permission** that says which organisations' **Persons** it covers, such as one **Service Unit** or the whole district.
_Avoid_: hospital_id filter, unit access

**Module Scope**:
The part of a **Permission** that says which **Modules** it covers. Access to the registry never implies access to a Module's data.
_Avoid_: Feature access, module flag

**Field-level Access**:
The part of a **Permission** that says which fields it covers, so that reaching a **Person** does not mean seeing everything about them.
_Avoid_: Column security, full record access

### Privacy and purpose

**Processing Purpose** (วัตถุประสงค์การประมวลผล):
The stated reason the registry or a **Module** uses personal data. Data is used only for a declared purpose, and only as much of it as that purpose needs.
_Avoid_: Use case, feature need

**Processing Declaration**:
The statement the registry and every **Module** must make before handling personal data: its **Processing Purpose**, legal basis, the data it requires, who may receive that data, and how long it is kept.
_Avoid_: Module config, data request

**Purpose and Legal Basis Review**:
The check a new **Module**'s **Processing Declaration** must pass before the Module is switched on. Being added to the platform gives a Module no right to registry data until it passes.
_Avoid_: Module approval, onboarding

**Privacy Notice** (ประกาศความเป็นส่วนตัว):
The versioned statement telling someone whose data Care Map holds, **Person** or not, or their lawful representative, how their data is used. The registry records whether, when and to whom each version was given, including when it could not be given. It is not consent.
_Avoid_: Consent form, ใบยินยอม

**Data Subject Request** (คำขอใช้สิทธิของเจ้าของข้อมูล):
A request by someone whose data Care Map holds, **Person** or not, or by their representative, to exercise a legal right over their data, which is considered, decided, recorded and tracked to completion.
_Avoid_: Complaint, delete request

**Data Retention Policy** (นโยบายการเก็บรักษาข้อมูล):
The versioned rule for one category of data, within one domain and **Processing Purpose**, stating what starts the clock (**Retention Trigger**), how long the data is kept, how it is disposed of and who is responsible. There is no single period for the whole platform.
_Avoid_: Retention setting, cleanup rule, TTL

**Retention Trigger**:
The identifiable event from which a retention period is counted, such as a **Person** leaving Active status, a confirmed death, a Person becoming **Not in Source** or the end of a Module Enrollment. The date a record was last edited is never one.
_Avoid_: Last updated, age of record

**Data Disposition** (การกำจัดข้อมูล):
Disposing of data whose retention period has ended, by **Anonymization** or **Permanent Deletion**, after a person has reviewed and approved it. Each **Module** disposes of its own data; the registry coordinates disposition for a whole **Person** as a process, and the **Lifecycle Coordinator** delivers the **Lifecycle Command** to every Module and tracks its confirmation.
_Avoid_: Cleanup, purge, auto-delete

**Anonymization** (การทำให้เป็นข้อมูลนิรนาม):
Changing data so that nobody can identify the **Person** again, used only when there is a purpose for keeping the statistics and re-identification can truly be prevented. Data that can still be linked back to a Person ID is pseudonymous, not anonymous.
_Avoid_: De-identification, pseudonymization, masking

**Permanent Deletion** (การลบถาวร):
Removing data for good, used when no purpose supports keeping it or it cannot be safely anonymized.
_Avoid_: Hide, soft delete, archive

**Retention Hold** (การระงับการกำจัดข้อมูล):
A pause on **Data Disposition** for stated records, with a reason, a scope, an approver, a start date and a date for review. It never runs without a review date.
_Avoid_: Freeze, exemption, keep forever

**External Service Registry**:
The list of every outside service the platform may contact, from the browser or from the server, each with its provider, purpose, allowed domains, the data sent to it and its approval status. Anything not on the list is refused.
_Avoid_: Allowed domains list, CSP config, integrations

**External Navigation** (การนำทางภายนอก):
Handing a **Dwelling**'s location to an outside mapping or routing service so a user can travel there. It is off unless approved, and then happens only when a permitted user deliberately confirms it, is recorded, and carries the location and nothing else.
_Avoid_: Open in Google Maps, map link

**Legal and Privacy Approval**:
The confirmation by the organisation's legal or data-protection officer. It is required before the architecture is finally signed off and before any real personal data enters the platform, and again, separately, for each feature an ADR names, such as public reporting and **External Navigation**.
_Avoid_: Sign-off (unqualified), PDPA check

### Health

**Dependency Level** (ระดับภาวะพึ่งพิง):
How far a **Person** depends on others, as the **Source** states it: bed-bound (ติดเตียง), home-bound (ติดบ้าน), socially active (ติดสังคม), or not stated. Care Map takes it as stated, whatever the person's age, and neither assesses nor changes it. Only for an **Added Person**, whom the source does not list, do staff state it.
_Avoid_: ADL group, patient group

**Chronic Disease Group** (กลุ่มโรคเรื้อรัง):
One of the groups of long-term illness the **Source** states for a **Person**. Care Map shows it and lets staff choose people by it. It puts nobody in the **Vulnerable Group** or the **At-Risk Group**.
_Avoid_: Diagnosis, NCD flag

### Modules

**Module**:
A self-contained part of the platform that owns its own data and rules and is reached by others only through its **Public Contract**. Every Module is either the **Core Module** or a **Feature Module**.
_Avoid_: Plugin, feature, sub-system

**Platform Layer**:
The shared services that every **Module** uses and none owns: authentication, authorization, the **Audit Log**, event delivery, the **Lifecycle Coordinator**, scheduling, cryptography, the import foundation, public reporting and the **Deployment** configuration. It is not a Module, though it owns tables of its own. Elsewhere in this glossary "the platform" means the whole system, and the **Working Target** means where it is hosted.
_Avoid_: Core, shared module, infrastructure (for all of it)

**Core Module**:
The registry seen as a **Module**: it owns the **Population Copy**, each **Added Person**, the **Dwellings**, the **Risk Areas**, the **Evacuation Places** and the **Incident Map**. It obeys the same boundary and ownership rules as any other and knows nothing about any **Feature Module**.
_Avoid_: Core layer, shared database, base

**Feature Module**:
A **Module** added beside the **Core Module** for one purpose. It may rely on the Core Module's **Public Contract** but never on another Feature Module. Flood and PM2.5 were built as such before ADR-0046 and are not part of the product now.
_Avoid_: Hazard plugin, sub-app

**Public Contract**:
What a **Module** offers to the others: the questions it answers, the requests it accepts and the errors it can return. Nothing else inside a Module may be used from outside it.
_Avoid_: Internal service, shared repository, API (unqualified)

**Module ID**:
The permanent identifier of a **Module**, which stays the same whatever name the Module is shown under.
_Avoid_: Module name, display name, slug

**Module Manifest**:
A **Module**'s declaration of what it is and what it needs: what it depends on, what it offers, what it owns, what it listens to, what duties it carries and its **Processing Declaration**. It only declares; it holds no rules, secrets or personal data.
_Avoid_: Plugin config, module settings

**Module Activation Status**:
Whether a **Module** may operate: **Not Activated**, **Activated**, **Suspended** or **Retired**. It is separate from the Module's code being present or deployed, changes only with approval, and is recorded with an audit trail.
_Avoid_: Enabled flag, feature flag, deployed

**Not Activated**:
The **Module Activation Status** every new **Module** starts in. It cannot reach real personal data or do its normal work.
_Avoid_: Disabled, hidden, coming soon

**Activated**:
The **Module Activation Status** of a **Module** approved to operate, reached only after its reviews pass and an authorised person approves. Named so that it is not confused with the Active Registration Status of a **Person**.
_Avoid_: Active (for a Module), enabled, live

**Suspended**:
The **Module Activation Status** of a **Module** whose normal work has stopped but which still holds data. It must go on meeting its **Lifecycle Obligations**, with access limited to that task. This is a **Module Activation Status**; an account that may not be used is described by its **User Account Status**.
_Avoid_: Disabled, off, paused

**Awaiting Re-approval**:
A **Module** that is **Activated** under an earlier version of its **Processing Declaration** than the one it now declares. It does no normal work until an authorised person approves the new version; its **Lifecycle Obligations** continue. It is a condition of the Module, not a **Module Activation Status**.
_Avoid_: Stale, outdated, needs review

**Retired**:
The **Module Activation Status** of a **Module** that no longer holds any data and has nothing pending, reached only after its **Data Disposition** has been verified.
_Avoid_: Removed, deleted, uninstalled

**Lifecycle Obligation**:
A duty a **Module** keeps for as long as it holds data about a **Person**, whatever its **Module Activation Status**: acting on a confirmed death and carrying out **Data Disposition**.
_Avoid_: Cleanup task, optional handler

**Domain Event**:
A fact that has already happened inside a **Module**, announced so that others can react, such as a confirmed death, a Relocation or a Dwelling Correction. It carries only what is needed to act on it, and by itself it obliges nobody; where every Module must act on the fact, a **Lifecycle Command** follows it.
_Avoid_: Notification, message, registry event

**Lifecycle Command**:
An instruction every **Module** concerned must carry out and confirm, sent by the **Lifecycle Coordinator**: to end active enrollments after a confirmed death, or to carry out **Data Disposition** for a **Person**. Unlike a **Domain Event**, it is not finished until every Module concerned has confirmed, and for Data Disposition until the result has been verified.
_Avoid_: Event, broadcast, cleanup signal

**Lifecycle Coordinator**:
The part of the **Platform Layer** that sends a **Lifecycle Command** to every **Module** concerned, including one that is **Suspended** or has a **Lifecycle Obligation** outstanding, and tracks each one's confirmation.
_Avoid_: Event dispatcher, cleanup job, registry callback

### Replatforming

**Deployment** (การติดตั้ง):
One running instance of the platform, serving exactly one district, with its own database, encryption keys, secrets, authentication and backups. Deployments share a codebase and nothing else; no data passes between them automatically.
_Avoid_: Tenant, site, instance of a tenant

**Geographic Scope** (ขอบเขตพื้นที่):
The province and district a **Deployment** serves, stated once in its configuration, used by every **Module** alike, and never changed for the life of the Deployment's data. For Care Map it is Phrae (54), Song district (5406).
_Avoid_: Hard-coded district, area filter, tenant

**Provisional Architecture Sign-off**:
The Product Owner's acceptance of the architecture decisions as the baseline for discovery, specification and development with **Synthetic Data**. It permits nothing that touches production or real data, and it does not mean any control has been tested.
_Avoid_: Architecture Sign-off (unqualified), approval to build for production

**Final Architecture Sign-off**:
The confirmation that the architecture stands: **Legal and Privacy Approval** has passed, the technical spikes the architecture depends on are concluded, the health criteria are endorsed and no architecture blocker remains.
_Avoid_: Architecture Sign-off (unqualified), go-live approval

**Production Readiness Sign-off**:
The confirmation that the built system is ready for production use: its gates and controls verified in fact, recovery and migration rehearsed, and the operational and privacy documents ready. Real personal data also requires **Legal and Privacy Approval**, which this does not replace. Activating a **Module** or publishing the public dashboard still needs its own approval.
_Avoid_: Go-live, launch approval, final sign-off

**Real-Data Gate**:
The approvals that must all be in place before a **Deployment** processes real personal data: **Legal and Privacy Approval** and the **Production Readiness Sign-off** (ADR-0034). A production Deployment declares that it has passed the gate by naming the record of each approval in its configuration, which the **Operator** sets. Only then may it turn the Synthetic Data label off (ADR-0039).
_Avoid_: Go-live switch, real-data mode, production flag

**Operator** (ผู้ปฏิบัติการ):
The person who approves every operational action on production and answers for it. Anyone else, an AI agent included, acts there only under the Operator's approval.
_Avoid_: Administrator (a **System Administrator** is a user role), sysadmin, deployer

**Release** (รุ่นเผยแพร่):
One version of Care Map made for production, identified by its version, the commit it was built from and the digest of its build, which the **Operator** approves before it is deployed. What was verified is what is deployed.
_Avoid_: Build, deployment (the act of putting a Release into service), merge to main

**Recovery Set** (ชุดกู้คืน):
An encrypted copy of the database made by the **Operator** for long-term recovery, with a record of what it holds: schema version, **Release**, time taken, integrity check and key version. It is kept apart from the repository and from the keys needed to read it, and is never restored into development or staging.
_Avoid_: backup.sql, dump, snapshot

**Disposition Record**:
The list of what has been disposed of and when, kept apart from any recovery point so that a restore cannot bring disposed data back into use. A reference to a **Person** in it is still personal data, not anonymous data.
_Avoid_: Deletion log, tombstone table

**Working Target**:
The platform the system is designed and developed against while it is not yet approved to hold real personal data. It becomes the production platform only through **Legal and Privacy Approval**.
_Avoid_: Production platform, chosen platform, approved stack

**Synthetic Data** (ข้อมูลสังเคราะห์):
Invented records that describe no real individual, and the only personal-looking data allowed in development, staging and on the **Working Target** before **Legal and Privacy Approval**.
_Avoid_: Test patients, sample of real data, masked production data

**Migration Baseline**:
The records held by the legacy Care Map at cutover. They give only what Care Map records itself, such as the locations of houses, matched to **Population Records**; they do not supply the people.
_Avoid_: Legacy schema, seed data
