# Care Map

Domain language for the multi-hazard health platform of the Song District Public Health Office (สสอ.สอง), which keeps one registry of vulnerable people and lets each hazard module plan care for the people it follows.

## Language

### Registry

**Vulnerable Person Registry** (ทะเบียนบุคคลกลุ่มเปราะบาง):
The single authoritative record of every **Person** the district health office tracks because of vulnerability. It is neither a register of the whole district population, which the **Population Copy** holds beneath it, nor a medical record system.
_Avoid_: Central Health Registry, patient registry, population registry, patients sheet

**Source** (ต้นทาง):
The Ministry of Public Health's systems that Care Map copies from: its population system, for people, and ThaiPHC, for villages, **Service Units** and **Service Areas**. Care Map reads them and never writes to them.
_Avoid_: Upstream, ThaiPHC (for both), HDC

**Population Copy** (สำเนาประชากร):
The read-only copy of everyone the **Source** lists in the district, updated one way from it and never edited in Care Map. The **Vulnerable Person Registry** stands on it and owns it.
_Avoid_: Population registry, master patient index, synced data

**Population Record**:
One individual in the **Population Copy**, with the facts the source states about them. It becomes a **Person** when a **Vulnerability Membership** or an **Emergency Enrollment** begins. One that never became a Person is permanently deleted without review once it has been **Not in Source** for a set period. One whose Person's data has been through **Data Disposition** carries a mark of that, and what the **Source** states begins no membership for it again.
_Avoid_: Citizen row, source person, personal record

**Source Update** (การอัปเดตจากต้นทาง):
One reading of the source that renews the **Population Copy** and the master data. It is declared as an **Import Profile** is, changes nothing that Care Map recorded itself, and never writes to the source.
_Avoid_: Sync, scrape, import, round

**Not in Source** (ไม่พบในต้นทาง):
The condition of a **Population Record** that a reading of the **Source**'s whole list no longer found. It takes a **Person** off the ordinary lists and is not a **Registration Status**; a Person on the lists of an open **Flood Event** or with an open **Module Enrollment** stays there until it closes. The record stays findable with the mark, and the mark goes when the source lists the person again.
_Avoid_: Hidden, deleted, missing, inactive

**Population Count** (ยอดประชากรรายรอบ):
The totals one **Source Update** records about the **Population Copy**, including how many people became **Not in Source** and how many returned. It is kept after the records it counted are gone.
_Avoid_: Snapshot, statistics table, headcount

**Person** (บุคคล):
Someone in the **Population Copy** who holds, or has held, at least one **Vulnerability Membership** or an **Emergency Enrollment**, and is therefore in the **Vulnerable Person Registry**.
_Avoid_: Patient (ผู้ป่วย), resident, case

**Person ID**:
The one permanent identifier the registry gives a **Person**. It carries no meaning, never changes, is never reused, and is not built from any document number.
_Avoid_: Patient ID, HN, national ID

**Person Identity**:
The details that establish who a **Person** is and tell them apart from everyone else, such as their **Person Name** and **Date of Birth**, kept apart from their **Health Profile**.
_Avoid_: Demographics, patient info

**Person Name** (ชื่อ-สกุล):
What a **Person** is called, recorded as three separate parts: a **Name Title**, a given name (ชื่อ) and a family name (นามสกุล). Only the given name is always present; a missing part is left empty and never invented.
_Avoid_: Full name as one field, display name

**Name Title** (คำนำหน้าชื่อ):
The form of address placed before a **Person**'s given name, one of a declared list of general titles (นาย, นาง, นางสาว, เด็กชาย, เด็กหญิง) that holds no rank, taken from the **Source** where it states one. It is kept apart from the name and from sex, and neither is ever worked out from the other.
_Avoid_: Prefix, rank, salutation

**Person Identifier** (เอกสารระบุตัวตน):
A number from an identity document held by a **Person**, kept with its type and apart from **Person Identity**. A Person may have several or none; the Thai national ID is one type, and one is never invented. The Thai national ID is the one the source states; a person the source gives none is shown as having none.
_Avoid_: id_card, ID number, เลขบัตรสมมติ

**Identifier Validation**:
Checking that a **Person Identifier** is well formed and held by no other record. One that fails is kept as the **Source** states it, shown as failing, and recognises nobody. It says nothing about whether the number belongs to this individual.
_Avoid_: Identity check, verified ID

**Identity Verification** (การยืนยันตัวตน):
Establishing that a **Person** really is who their record says, with the outcome kept as a status. A valid **Person Identifier** does not provide it.
_Avoid_: ID validation, format check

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
When a **Person** was born, recorded as a full date, as a year only, or as unknown. A date is never invented to fill the gap.
_Avoid_: Age, estimated birthday

**Recorded Age** (อายุที่บันทึก):
An age stated for a **Person** together with the date it was true and where it came from, kept when no **Date of Birth** is known. It is never turned into an exact Date of Birth.
_Avoid_: Age, current age

**Record Relink** (การผูกรายการใหม่):
Tying a **Person** to a new **Population Record** of the same individual, when the source listed them again under a record Care Map could not recognise. It is done by an authorised person after checking, the **Person ID** does not change, and it can be undone. Care Map joins no two records in any other way.
_Avoid_: Merge, deduplication, carry-over

**Data Import** (การนำเข้าข้อมูล):
Bringing a batch of records into the platform from a file in normal operation. It passes the same validation, authorization, audit and domain rules as entry through the screens, and differs from the one-off migration only in its workflow and permissions.
_Avoid_: Upload, bulk edit, table import, ETL

**Import Profile**:
The fixed, versioned declaration of one kind of **Data Import**: which domain owns it, where the data comes from, which fields it accepts, who may run it and for what **Processing Purpose**. Nothing is imported from a file except through a profile.
_Avoid_: Column mapping, import settings, generic import

**Import Batch**:
One run of a **Data Import**, with its own identity and a recorded outcome for every row, so that it can be resumed, repeated without changing anything, and reconciled afterwards.
_Avoid_: Upload, job, file

**Source Record**:
The record in another system that a piece of registry data was copied from, named by its source system and its identifier there, so that reading it again changes nothing.
_Avoid_: Import row, external ID

**Effective Time** (เวลาที่เกิดขึ้นจริง):
When a recorded fact actually happened, kept separately from when it was entered. Every record made in the field carries both. It defaults to the moment of entry, may be set earlier for something recorded late, and is never in the future.
_Avoid_: Timestamp (unqualified), created at, last updated

### Registration lifecycle

**Registration Status** (สถานะการขึ้นทะเบียน):
Where a **Person** stands in the registry: **Active**, **Inactive**, **Moved Out** or **Registered in Error**. Every change records when it took effect, when it was recorded, why, by whom and from what source, and only the registry changes it, never a **Module**.
_Avoid_: hidden, deleted, removed

**Active** (อยู่ในทะเบียน):
The **Registration Status** of a **Person** the registry is currently looking after.
_Avoid_: Visible, not hidden

**Inactive** (พักทะเบียน):
The **Registration Status** of a **Person** who holds no **Vulnerability Membership** in effect and no open **Emergency Enrollment**. They become Active again under the same **Person ID** when one begins.
_Avoid_: Hidden, archived, discharged

**Moved Out** (ย้ายออกนอกพื้นที่):
The **Registration Status** of a **Person** who now lives outside the district. It differs from a **Relocation** within the district, and they can become **Active** again under the same **Person ID**.
_Avoid_: Hidden, deleted, relocated

**Registered in Error** (ขึ้นทะเบียนผิดพลาด):
The **Registration Status** of a **Person** who should never have been one: the wrong person added by staff, or the second of two Persons that a **Record Relink** found to be one individual. It is not counted as valid in any report or operational list, and keeps its audit trail.
_Avoid_: Deleted, duplicate, void

**Vital Status** (สถานะการมีชีวิต):
Whether a **Person** is alive, **Deceased** or of unknown vital status, kept apart from **Registration Status** so that being alive is never confused with being registered.
_Avoid_: patient_status, alive flag

**Deceased** (เสียชีวิต):
The **Vital Status** of a **Person** whose death has been confirmed, recorded with the date of death and a source from a declared list. An unconfirmed report of death leaves the Vital Status unknown and ends nothing. Confirmation ends their memberships, **Residence**, **Care Responsibility** and every active **Module Enrollment**, with all history kept. A mistaken confirmation is put right through a correction workflow, which never reopens an earlier **Module Enrollment** automatically.
_Avoid_: Hidden, removed, inactive

### Residence and care

**Dwelling** (หลังคาเรือน):
A physical place where one or more **Persons** live, recorded once in the **Vulnerable Person Registry** with its address and its location. It is made from the address the source states, and Persons whose address there is the same house share it until staff separate them. Its village is the one named in its address, never one inferred from its location; where the two disagree, the Dwelling goes to **Data Quality Review**. It carries no facts about any hazard and no list of occupants who are not Persons.
_Avoid_: Household (ครัวเรือน), house row, home coordinates

**Dwelling ID**:
The one permanent identifier the registry gives a **Dwelling**.
_Avoid_: House number (บ้านเลขที่), house ID

**Residence** (ที่พักอาศัย):
The fact that a **Person** lives at a **Dwelling** during a period of time, kept apart from **Person Identity**. Several Persons may hold a Residence at the same Dwelling, and past Residences are kept as history.
_Avoid_: Address, home, house coordinates

**Primary Residence** (ที่พักอาศัยหลัก):
The **Residence** at the **Dwelling** where a **Person** normally lives now. A Person has at most one at a time.
_Avoid_: Current address, main house

**Relocation** (การย้ายที่พักอาศัย):
A **Person** moving from one **Dwelling** to another, which ends one **Residence** and begins the next. The Dwellings themselves do not change.
_Avoid_: Address change, editing the address

**Dwelling Correction** (การแก้ไขข้อมูลหลังคาเรือน):
Putting right the address or location of a **Dwelling** because it was wrong: the address when the **Source** corrected it, the location by staff. Nobody has moved, and everyone living there is affected together.
_Avoid_: Moving the pin, relocation

**Dwelling Merge** (การรวมหลังคาเรือน):
Declaring that two recorded **Dwellings** are the same physical place. It happens only after a person has checked and confirmed it, never from a matching house number or location alone, and can be undone.
_Avoid_: Deduplication, auto-match

**Care Network** (เครือข่ายผู้ดูแล):
The people who look after a **Person**: the **Caregivers** that staff record, each with a role, a status and a history of changes, and the **Three Doctors** the source names. It belongs to the **Vulnerable Person Registry**.
_Avoid_: Contacts, caregiver fields

**Caregiver** (ผู้ดูแล):
Someone in a **Person**'s **Care Network** who gives them day-to-day care. A Person may have several, and a Caregiver who is also in the registry is the same **Person**, not a second record of them.
_Avoid_: Carer, volunteer

**Primary Caregiver** (ผู้ดูแลหลัก):
The **Caregiver** who carries the main responsibility for a **Person**.
_Avoid_: Main contact, next of kin

**Health Volunteer** (อสม.):
The village health volunteer the source names for a **Person**, the first of their **Three Doctors**. Care Map shows them and does not record them itself.
_Avoid_: Volunteer (also used for neighbours who help informally, จิตอาสา), caregiver (ผู้ดูแล)

**Three Doctors** (3 หมอ):
The three people the source names for each person: a **Health Volunteer**, a public-health officer and a family doctor, each with a contact number.
_Avoid_: Care team, responsible staff

**No Caregiver** (ไม่มีผู้ดูแล):
The established fact that nobody is caring for a **Person**.
_Avoid_: Unknown caregiver, blank caregiver

**Caregiver Not Recorded** (ยังไม่มีข้อมูลผู้ดูแล):
The state in which nothing has been recorded yet about who cares for a **Person**. It is never shown or counted as **No Caregiver**.
_Avoid_: No caregiver, unknown

### Service units and responsibility

**Service Unit** (หน่วยบริการ):
A health facility that delivers care to **Persons**: a hospital (รพ.), a subdistrict health promoting hospital (รพ.สต.) or a community health station (สสช.).
_Avoid_: Hospital (for all of them), hosp, unit code

**District Health Office** (สำนักงานสาธารณสุขอำเภอ, สสอ.):
The body that oversees every **Service Unit** in the district. It is not a Service Unit and is never made responsible for a **Person** by default.
_Avoid_: Hospital 00588, default unit

**Care Responsibility** (ความรับผิดชอบดูแล):
The fact that a **Service Unit** looks after a **Person**: as the **Primary Responsible Unit** the source states, or as a **Supporting Care Unit** the **District Health Office** names. It decides which units' staff reach the Person, is separate from **Module Enrollment**, and ends with a confirmed death whatever the **Source** goes on stating.
_Avoid_: hospital_id, owner, assigned hospital

**Primary Responsible Unit** (หน่วยบริการหลักที่รับผิดชอบ):
The **Service Unit** the source states for a **Person**. A Person has at most one, and Care Map never assigns it.
_Avoid_: Owning hospital, home unit

**Supporting Care Unit** (หน่วยบริการร่วมดูแล):
A **Service Unit** that the **District Health Office** names to share in the care of one **Person** alongside the **Primary Responsible Unit**, such as a hospital that follows home oxygen outside its own **Service Area**. Its staff reach that Person. A Person may have several.
_Avoid_: Secondary hospital, co-owner

**Unassigned** (ยังไม่มีหน่วยรับผิดชอบ):
The state of a **Person** for whom the source states no unit and whose village lies in no **Service Area**. Only the **District Health Office** reaches them, and they are listed as such, never hidden by a default unit.
_Avoid_: 00588, default unit, district-owned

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
A user who works at a **Service Unit** and reaches people only through that unit's **Care Responsibility**, its **Service Area** and their own permissions.
_Avoid_: Viewer, hospital user

**District Health Office Staff** (เจ้าหน้าที่ สสอ.):
A user who works at the **District Health Office**. District-wide access is granted to them explicitly for an oversight duty, never implied by where they work. That access covers everyone in the **Population Copy** and the data of every **Module**, whichever unit is responsible.
_Avoid_: Supervisor, 00588 user, full-access user

**System Administrator** (ผู้ดูแลระบบ):
A user who manages accounts and settings. The role carries no access to health data by default; they may grant it, to themselves included, and every such change is recorded in the **Audit Log**.
_Avoid_: Admin (meaning sees everything), superuser

**Event Coordinator** (ผู้ประสานเหตุการณ์ภัย):
A **District Health Office Staff** member granted the **Permission** to declare, adjust and close a **Flood Event**, and to confirm, dismiss, adjust the area of and close a **PM2.5 Episode**. Service Unit Staff see events but hold no such Permission.
_Avoid_: Admin, incident commander, emergency mode user

**Registry Steward** (ผู้ดูแลความถูกต้องของทะเบียน):
A **District Health Office Staff** member granted the **Permission** to perform and undo a **Dwelling Merge** or a **Record Relink**, and to reverse a **Registered in Error** mark. Other District Health Office work, such as resolving **Data Quality Review** and naming a **Supporting Care Unit**, needs no such Permission.
_Avoid_: Admin, data admin, superuser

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

**Emergency Access** (การเข้าถึงฉุกเฉิน):
Access a user takes to **Persons** outside their normal **Permissions** during a declared hazard event, limited to that event, an area, certain data, certain actions and a period of time, with a stated reason and a review afterwards. It never includes any export, and never editing everything.
_Avoid_: Emergency mode, override, admin access

**Handoff Export** (การส่งออกเพื่อส่งต่อภารกิจ):
A file of **Persons** taken out of the platform for a stated mission, whether given to someone outside it, such as a rescue team, or prepared for staff to work from when the system is unavailable. It holds only what the mission needs and is recorded with who exported it, for whom and why. In V1 it is a printable document only; it carries no **Person Identifier**, ADL score or diagnosis, and every page shows its export reference, recipient and time.
_Avoid_: Excel export, emergency list, download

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
The identifiable event from which a retention period is counted, such as a **Person** leaving **Active** status, a confirmed death, a Person becoming **Not in Source** or the end of a **Module Enrollment**. The date a record was last edited is never one.
_Avoid_: Last updated, age of record

**Data Disposition** (การกำจัดข้อมูล):
Disposing of data whose retention period has ended, by **Anonymization** or **Permanent Deletion**, after a person has reviewed and approved it. Each **Module** disposes of its own data; the registry coordinates disposition for a whole **Person** as a process, and the **Lifecycle Coordinator** delivers the **Lifecycle Command** to every Module and tracks its confirmation.
_Avoid_: Cleanup, purge, auto-delete

**Anonymization** (การทำให้เป็นข้อมูลนิรนาม):
Changing data so that nobody can identify the **Person** again, used only when there is a purpose for keeping the statistics and re-identification can truly be prevented. Data that can still be linked back to a **Person ID** is pseudonymous, not anonymous.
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

### Public reporting

**Published Statistic** (สถิติที่เผยแพร่):
An approved, fixed measure shown to the public without sign-in, defined and calculated by the **Module** that owns the underlying data, declared as a metric with a metric ID, a definition, a version and a **Publication Policy**. A new Module's statistics are never published automatically.
_Avoid_: Custom metric, dashboard query, live figure

**Publication Policy**:
The approved rules under which a **Published Statistic** may be released: how small numbers are hidden, at what level of area, how often, and for how long a release stays valid.
_Avoid_: Dashboard settings, display options

**Publication Snapshot**:
A set of **Published Statistics** calculated in advance and checked for privacy before release, marked with the period it covers, when it was published and which **Publication Policy** version applied. The public sees only snapshots, never live data.
_Avoid_: Live stats, cache, real-time dashboard

**Suppressed** (ปิดบัง):
The state of a **Published Statistic** value deliberately hidden because it is small enough, or derivable enough from other values, to point to an individual. It is never shown as zero.
_Avoid_: Zero, blank, no data

**Unavailable** (ไม่มีข้อมูล):
The state of a value that could not be produced or obtained, whether a **Published Statistic** or an **Air Quality Reading**. It differs from **Suppressed**, from a true zero and from good news: an unavailable reading is never shown as clean air.
_Avoid_: Zero, suppressed, safe

### Health

**Health Profile** (ข้อมูลสุขภาพร่วม):
The health facts about a **Person** that are shared across **Modules**, such as their **Health Assessments** and **Medical Device Dependency**.
_Avoid_: Medical record (เวชระเบียน), EMR, chart

**Health Assessment** (การประเมินสุขภาพ):
A dated evaluation of one aspect of a **Person**'s health, held in their **Health Profile** with its date, assessor, data source and the version of the **Assessment Criteria** used. Every assessment is kept as history; an **ADL Assessment** is one kind.
_Avoid_: Screening result, health score

**Assessment Criteria** (เกณฑ์การประเมิน):
The versioned rules that turn a **Health Assessment**'s score into its result, approved by the responsible health officer before use and applied only to the population they suit.
_Avoid_: Thresholds, cut-offs, score ranges

**Current Assessment**:
The most recent confirmed **Health Assessment** of a given kind for a **Person**, judged by the date it was carried out, never by the date it was entered or imported.
_Avoid_: Latest import, last update

**Medical Device Dependency** (การพึ่งพาอุปกรณ์ทางการแพทย์):
A **Health Profile** fact that a **Person** relies on a medical device, including oxygen equipment but not limited to it.
_Avoid_: O2 flag, oxygen usage

**ADL Assessment** (การประเมิน ADL):
A **Health Assessment** that scores how far a **Person** depends on others for activities of daily living. It describes a Person; it is not a condition for being in the registry.
_Avoid_: ADL status, patient type

**Dependency Level** (ระดับภาวะพึ่งพิง):
How far a **Person** depends on others: bed-bound (ติดเตียง), home-bound (ติดบ้าน) or socially active (ติดสังคม). It is stated by the source or by a **Staff Confirmation**, which staff make directly or through an **ADL Assessment**, and each level shown says where it came from.
_Avoid_: ADL group, patient group

**Staff Confirmation** (เจ้าหน้าที่ยืนยัน):
A fact about a **Person** that staff state in Care Map from what they know at first hand, such as a **Dependency Level**, a disease, a death or a move out of the district, shown apart from what the source states. Where the two differ, the latest confirmation is the one Care Map uses.
_Avoid_: Override, correction, edit, verified

**Recheck** (ควรตรวจใหม่):
The mark on a fact or a **Residence** that staff should look at again: the **Source** changed after a **Staff Confirmation**, or Care Map made the Residence without them. What Care Map uses keeps applying until staff confirm, so it is not **Data Quality Review**.
_Avoid_: Stale, conflict, needs review

**Chronic Disease Group** (กลุ่มโรคเรื้อรัง):
One of the groups of long-term illness recorded for a person, stated by the source or added by a **Staff Confirmation**. Staff never remove one the source states, and none starts a **Vulnerability Membership** by itself.
_Avoid_: Diagnosis, NCD flag

**Movement Need** (การเคลื่อนย้าย):
A **Health Profile** fact stating how a **Person** can be moved: walking, with support, by wheelchair or on a stretcher.
_Avoid_: Mobility score, ADL

**Bed-bound** (ติดเตียง) and **Home-bound** (ติดบ้าน):
The two **Dependency Levels** that are also **Vulnerability Groups**.
_Avoid_: ADL group

**Socially Active** (ติดสังคม):
The **Dependency Level** of a **Person** who manages daily living without help. It is not a **Vulnerability Group**.
_Avoid_: Social group, ADL group

**Not Assessed** (ยังไม่ได้ประเมิน):
The state in which it is known that no assessment of a given kind has been made for a **Person**. It applies to **Health Assessments** and **Hazard Risk Assessments** alike and is never shown or counted as a result.
_Avoid_: Safe, default, blank

**Assessment Unknown** (ไม่ทราบผลประเมิน):
The state in which the registry cannot tell whether a **Person** was assessed or what the result was, as with legacy records that carry a group but no usable score. It is distinct from **Not Assessed** and from a confirmed result.
_Avoid_: Not assessed, blank

**Data Quality Review** (การทบทวนคุณภาพข้อมูล):
The process in which a person examines records that contradict themselves, with the original values kept intact. Nothing is corrected, and no value is chosen as true, without it.
_Avoid_: Auto-fix, cleanup, data cleansing

**Periodic Review** (การทบทวนข้อมูลตามรอบ):
The regular check by the **Primary Responsible Unit** that a **Person**'s registry facts are still current, at an interval set by the responsible health officer. The review date belongs to the Person, but facts may be confirmed one section at a time; the Person counts as reviewed once every section is confirmed. A Person past their review date is shown as possibly out of date; nothing is changed, removed or treated as wrong because a review is overdue.
_Avoid_: Expiry, stale record, re-registration

### Vulnerability and modules

**Vulnerability Group** (กลุ่มเปราะบาง):
A named category of people who need extra protection, such as bed-bound adults or young children with asthma. It belongs to the **Vulnerable Person Registry**, says why someone is vulnerable, and is not tied to any hazard.
_Avoid_: Risk group, target group, patient category

**Home Medical Device Dependent** (ผู้พึ่งพาอุปกรณ์การแพทย์ที่บ้าน):
The **Vulnerability Group** of **Persons** who have a **Medical Device Dependency**.
_Avoid_: Oxygen patient, device user

**Individual Follow-up Need** (ผู้มีโรคที่ต้องติดตามรายบุคคล):
The **Vulnerability Group** of **Persons** with a health condition that needs following one by one, such as a young child with asthma. It begins only by a **Staff Confirmation**, never from a **Chronic Disease Group** alone.
_Avoid_: Chronic patient, NCD group, risk group

**Vulnerability Membership**:
The fact that a **Person** belongs to a **Vulnerability Group**, recorded by the **Vulnerable Person Registry** with where the information came from, when it began, when it ended and how it changed. A Person may hold several at once, and ending one never removes the Person or their history.
_Avoid_: Group flag, tag, classification

**Module**:
A self-contained part of the platform that owns its own data and rules and is reached by others only through its **Public Contract**. Every Module is either the **Core Module** or a **Feature Module**.
_Avoid_: Plugin, feature, sub-system

**Platform Layer**:
The shared services that every **Module** uses and none owns: authentication, authorization, the **Audit Log**, event delivery, the **Lifecycle Coordinator**, scheduling, cryptography, the import foundation, public reporting and the **Deployment** configuration. It is not a Module, though it owns tables of its own. Elsewhere in this glossary "the platform" means the whole system, and the **Working Target** means where it is hosted.
_Avoid_: Core, shared module, infrastructure (for all of it)

**Core Module**:
The **Vulnerable Person Registry** seen as a **Module**. It obeys the same boundary and ownership rules as any other and knows nothing about any **Feature Module**.
_Avoid_: Core layer, shared database, base

**Feature Module**:
A **Module** that serves **Persons** for one hazard, such as Flood or PM2.5. It may rely on the **Core Module**'s **Public Contract** but never on another Feature Module.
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
The **Module Activation Status** of a **Module** approved to operate, reached only after its reviews pass and an authorised person approves. Named so that it is not confused with the **Active** **Registration Status** of a **Person**.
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
A fact that has already happened inside a **Module**, announced so that others can react, such as a confirmed death, a **Relocation** or a **Dwelling Correction**. It carries only what is needed to act on it, and by itself it obliges nobody; where every Module must act on the fact, a **Lifecycle Command** follows it.
_Avoid_: Notification, message, registry event

**Lifecycle Command**:
An instruction every **Module** concerned must carry out and confirm, sent by the **Lifecycle Coordinator**: to end active enrollments after a confirmed death, or to carry out **Data Disposition** for a **Person**. Unlike a **Domain Event**, it is not finished until every Module concerned has confirmed, and for Data Disposition until the result has been verified.
_Avoid_: Event, broadcast, cleanup signal

**Lifecycle Coordinator**:
The part of the **Platform Layer** that sends a **Lifecycle Command** to every **Module** concerned, including one that is **Suspended** or has a **Lifecycle Obligation** outstanding, and tracks each one's confirmation.
_Avoid_: Event dispatcher, cleanup job, registry callback

**Historical Snapshot**:
A copy of a few registry facts that a **Feature Module** keeps as they stood at one moment, allowed only where the correctness of a past record or report depends on it, and subject to a **Data Retention Policy**.
_Avoid_: Cache, local copy, read replica

**Module Enrollment**:
A **Module**'s own record that it is following a **Person** over a period of time. A Person may hold several at once, and ending one never removes the Person or their history.
_Avoid_: Subscription, module flag, registration

**Enrollment Criteria**:
The rules a **Module** sets for itself to decide which **Persons** it follows. Changing them never changes what a **Vulnerability Group** means.
_Avoid_: Eligibility filter, inclusion rule

**Hazard Risk Assessment**:
A **Module**'s judgement of how much danger its hazard poses, made about a **Person** or about a **Dwelling** as the Module decides. It exists only once someone has made it.
_Avoid_: risk_level (the legacy field), risk flag, safe by default

**Not Enrolled**:
The state of a **Person** whom a **Module** is not following. It says nothing about their risk.
_Avoid_: Safe, not at risk

**Low Risk**:
The outcome of a **Hazard Risk Assessment** that found little danger to the **Person**.
_Avoid_: Safe (ปลอดภัย) as a starting value

### Flood

**Flood Exposure Assessment** (การประเมินความเสี่ยงน้ำท่วมของหลังคาเรือน):
The Flood **Module**'s dated judgement of how exposed a **Dwelling** is to flooding in general, kept as history with its assessor, source and **Assessment Criteria** version. It is the Flood Module's **Hazard Risk Assessment**, it concerns the house and not any one occupant, and it is separate from what happens in a particular **Flood Event**.
_Avoid_: risk_level, flood risk of a patient, safe

**Flood Eligibility**:
Whether a **Person** meets the vulnerability and device-dependency part of the Flood **Module**'s **Enrollment Criteria**. It is separate from whether they are enrolled and from whether their **Dwelling** has been assessed.
_Avoid_: Enrolled, at risk

**Assessment Queue** (คิวรอประเมิน):
The **Dwellings** that have no **Flood Exposure Assessment** yet. Being in the queue is **Not Assessed**, never **Low Risk**.
_Avoid_: Safe list, default low risk

**Emergency Enrollment**:
Enrolling a **Person** in the Flood **Module** during a **Flood Event** although they were not assessed or not enrolled before, under the permissions and criteria set for it. **Service Unit Staff** and an **Event Coordinator** may do it. Someone the **Source** lists who holds no **Vulnerability Membership** becomes a Person by it, **Active** while it is open; when the event closes, staff confirm a membership or the Person becomes **Inactive**.
_Avoid_: Ad hoc add, temporary patient

**Event Outsider** (คนนอกทะเบียน):
Someone who needs help during a **Flood Event** and whom the **Source** does not list. They are recorded in that Flood Event only, are not a **Person**, and the record closes with the event.
_Avoid_: Unregistered patient, temporary Person, walk-in

**Flood Event** (เหตุการณ์น้ำท่วม):
A real flood declared by an authorised person, with an identity, an area, a period, a status and a history of changes. Its area is a set of subdistricts or villages within the **Geographic Scope**, which may be widened or narrowed while the event is open, with each change kept in its history. Its name and start time may be corrected with a reason while it is open, and the original values stay in that history. Several Flood Events may be open at once, but their areas never overlap. Only an **Event Coordinator** declares, adjusts, corrects or closes one. Once closed it is read-only, except for a correction made with a reason, which keeps the original value and is shown in the event's summary. It is not the search area or radius a user draws on a map, and declaring it grants nobody **Emergency Access** by itself.
_Avoid_: Emergency mode, radius, disaster area

**Evacuation Priority** (ลำดับความเร่งด่วนในการอพยพ):
How urgently a **Person** should be moved, worked out for each Person from their health, dependency, medical devices, **Care Network** and the flood situation under versioned criteria. It is never typed in.
_Avoid_: risk_level, urgent flag, อพยพด่วน

**Priority Override**:
An authorised person's replacement of a calculated **Evacuation Priority**, with a reason and an audit trail. The calculated value is kept unchanged beside it.
_Avoid_: Editing the priority, manual risk

**Evacuation Status** (สถานะการอพยพ):
How far the evacuation of one **Person** has progressed within one **Flood Event**: not yet contacted, awaiting evacuation, evacuated (with the **Evacuation Location**), staying in place (with a reason: refused to move, or judged safe) or unreachable. Not yet contacted is never counted as awaiting evacuation. The legacy "อพยพด่วน" was this, not a level of risk.
_Avoid_: risk_level evacuate, อพยพด่วน as a risk level

**Evacuation Plan** (แผนอพยพ):
The Flood **Module**'s plan for moving people to safety, made for a **Dwelling** while its outcome is tracked for each **Person**.
_Avoid_: Reserve house, evacuation fields

**Evacuation Location** (จุดอพยพ):
The destination people are to be taken to under an **Evacuation Plan**. It belongs to the Flood **Module**. A Person evacuated somewhere not on the list, such as a relative's house, is recorded as evacuated elsewhere with a short note; that never creates an Evacuation Location.
_Avoid_: Reserve house (บ้านสำรอง), สถานที่อพยพ

### PM2.5

**Air Quality Reading** (ค่าคุณภาพอากาศ):
A PM2.5 value for an area at a point in time, held by the PM2.5 **Module** with its source, what kind of measurement it is, the period it is averaged over and how current it is. It is environmental data about a place, not data about any **Person**.
_Avoid_: PM2.5 number (unqualified), AQI of a patient

**Stale** (ข้อมูลไม่เป็นปัจจุบัน):
The state of an **Air Quality Reading** older than the age allowed for it. It is shown as stale with its time, never as current.
_Avoid_: Latest, current

**PM2.5 Episode** (ช่วงสถานการณ์ฝุ่น):
A period in which the **Air Quality Readings** for one or more subdistricts within the **Geographic Scope** exceed an approved level. The system detects and proposes it; an **Event Coordinator** confirms or dismisses it, adjusts its area while it is open, and closes it, and it may be open at the same time as a **Flood Event**. Detection alone enrols nobody, contacts nobody and grants nothing.
_Avoid_: Alert, automatic warning, red day

**Individual Monitoring** (การติดตามรายบุคคล):
The PM2.5 **Module** following an enrolled **Person** one by one, because a confirmed health reason makes it necessary. A person enrolls them deliberately under approved criteria; it never happens automatically, and age or pregnancy alone never puts someone under it.
_Avoid_: Risk group list, PM2.5 patients

**Area-based Protection** (มาตรการป้องกันระดับพื้นที่):
Advice and protective measures the PM2.5 **Module** directs at an area, for the general public and for at-risk people who are not registered. Nobody needs a **Person** record to receive it, and the people it reaches are never counted together with those under **Individual Monitoring**.
_Avoid_: Unregistered patients, wider risk group enrollment

**Protection Action** (การดำเนินมาตรการระดับพื้นที่):
One recorded instance of **Area-based Protection**: what was done, in which subdistrict, when, by whom and with what quantity of supplies, such as a warning passed on through health volunteers, masks handed out or a clean-air room opened. Its type comes from a declared list. Any **Service Unit** may record one for any subdistrict in the **Geographic Scope**, and the recording unit is kept. It names no **Person**.
_Avoid_: Campaign, distribution list, beneficiary record

**Monitoring Record** (บันทึกการติดตาม):
The PM2.5 **Module**'s history of what was done for a **Person** under **Individual Monitoring**: contacts made, advice given, protective measures provided and the outcome of any referral. It holds no diagnosis and no treatment.
_Avoid_: Medical record, visit note, case file

**Issued Equipment** (อุปกรณ์ที่ให้บ้านยืม):
One item, such as an air purifier, that the PM2.5 **Module** records as lent to the **Dwelling** of a **Person** under **Individual Monitoring**, with the day it was issued and later the day it came back. Its kind comes from a declared list. It refers to the **Dwelling** and to the enrollment it was issued under, and is never a fact of the registry's **Dwelling**. A return is recorded even after that enrollment has ended.
_Avoid_: Medical device (a **Medical Device Dependency** is the Person's own health fact), donation, supplies

**Warning-sign Screening** (การคัดกรองสัญญาณเตือน):
A check of symptoms or warning signs recorded only as far as is needed to follow a **Person** up and refer them on, under approved criteria. It is not a diagnosis.
_Avoid_: Diagnosis, clinical assessment, symptom diary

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
