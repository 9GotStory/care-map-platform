import type { DependencyLevel } from '@shared/modules/adl-criteria';
import type { StoredAdlDataSource } from '@shared/schemas/adl';
import type {
  NoNationalIdReason,
  PersonSection,
  RecordedAgeSource,
  RegistrationStatus,
  SectionPart,
  Sex,
  VitalStatus,
} from '@shared/schemas/person';
import type { DataQualityItemType } from '@shared/schemas/data-quality';
import type { CaregiverRole } from '@shared/schemas/care-network';
import type { MedicalDevice } from '@shared/schemas/medical-device';
import type { RefusalReasons } from '@/lib/failure-code';

/** Thai labels for the registry's declared lists (#12); provisional until the PO confirms them (#104). */
export const SEX_LABEL: Record<Sex, string> = {
  male: 'ชาย',
  female: 'หญิง',
  unknown: 'ไม่ทราบ',
};

export const NO_NATIONAL_ID_REASON_LABEL: Record<NoNationalIdReason, string> = {
  no_card: 'ไม่มีบัตรประชาชน',
  not_yet_known: 'ยังไม่ทราบเลข',
  not_thai_national: 'ไม่มีสัญชาติไทย',
  number_pending_entry: 'มีเลขแล้ว รอบันทึกในระบบ',
};

/** Reasons that leave the number still to complete, shown in the data-quality language. */
export const NUMBER_STILL_TO_COMPLETE: ReadonlySet<NoNationalIdReason> = new Set([
  'not_yet_known',
  'number_pending_entry',
]);

export const RECORDED_AGE_SOURCE_LABEL: Record<RecordedAgeSource, string> = {
  the_person: 'เจ้าตัว',
  a_relative: 'ญาติ',
  a_document: 'เอกสาร',
};

/** The Dependency Level each provisional ADL band gives (GLOSSARY). */
export const DEPENDENCY_LEVEL_LABEL: Record<DependencyLevel, string> = {
  bed_bound: 'ติดเตียง',
  home_bound: 'ติดบ้าน',
  socially_active: 'ติดสังคม',
};

/**
 * Where an ADL Assessment came from (#15; Product Owner, 2026-12-14): the three
 * staff choose, and the two the registry records itself (#12, ADR-0033).
 */
export const ADL_DATA_SOURCE_LABEL: Record<StoredAdlDataSource, string> = {
  home_visit: 'เยี่ยมบ้าน',
  at_service_unit: 'ที่หน่วยบริการ',
  existing_record: 'จากบันทึกหรือเอกสาร',
  registration: 'ตอนลงทะเบียน',
  import: 'นำเข้าข้อมูล',
};

/** The sections a person page asks to complete, as the page names them. */
export const PERSON_SECTION_LABEL: Record<PersonSection, string> = {
  date_of_birth: 'วันเกิด',
  national_id: 'เลขประจำตัวประชาชน',
  dwelling_location: 'พิกัดที่อยู่',
  caregiver: 'ผู้ดูแล',
  adl: 'การประเมิน ADL',
  medical_device_dependency: 'อุปกรณ์การแพทย์',
  responsible_unit: 'หน่วยบริการหลักที่รับผิดชอบ',
};

/** What each part of a registry section is called when the section says whether it is recorded (#20). */
export const SECTION_PART_LABEL: Record<SectionPart, string> = {
  ...PERSON_SECTION_LABEL,
  name: 'ชื่อ',
  sex: 'เพศ',
  contact_numbers: 'เบอร์ติดต่อ',
  address: 'ที่อยู่',
  memberships: 'กลุ่มเปราะบาง',
};

/** GLOSSARY's Thai for Registration Status (สถานะการขึ้นทะเบียน); Active and Inactive have none yet. */
export const REGISTRATION_STATUS_LABEL: Record<RegistrationStatus, string> = {
  active: 'ใช้งาน',
  inactive: 'ไม่ใช้งาน',
  moved_out: 'ย้ายออกนอกพื้นที่',
  registered_in_error: 'ขึ้นทะเบียนผิดพลาด',
};

/** GLOSSARY's Thai for Vital Status (สถานะการมีชีวิต); unknown is shown as a data-quality tag. */
export const VITAL_STATUS_LABEL: Record<Exclude<VitalStatus, 'unknown'>, string> = {
  alive: 'มีชีวิต',
  deceased: 'เสียชีวิต',
};

/** Why the server refused a registration, by its code. */
export const REGISTRATION_REFUSAL: RefusalReasons = {
  FUTURE_DATE: 'วันที่ต้องไม่เลยวันนี้',
  NO_REGISTRY_REASON: 'ผลการประเมินนี้ยังไม่มีเหตุให้อยู่ในทะเบียน',
  VILLAGE_NOT_FOUND: 'ไม่พบหมู่บ้านนี้ในข้อมูลหลัก',
  SERVICE_UNIT_NOT_FOUND: 'ไม่พบหน่วยบริการนี้ในข้อมูลหลัก',
  RESPONSIBLE_UNIT_REQUIRED: 'เลือกหน่วยบริการหลักที่รับผิดชอบ หรือ “ยังไม่มีหน่วยรับผิดชอบ”',
  NOT_YOUR_UNIT: 'บัญชีนี้ลงทะเบียนให้หน่วยนี้ไม่ได้',
  DWELLING_NOT_FOUND: 'ไม่พบบ้านที่เลือกแล้ว เลือกบ้านอีกครั้ง',
  FORBIDDEN: 'บัญชีนี้ลงทะเบียนให้หน่วยนี้ไม่ได้',
  VALIDATION_ERROR: 'ข้อมูลบางช่องไม่ถูกต้อง',
};

/** Why a Relocation was refused, as the one save-failure message says it. */
export const RELOCATION_REFUSAL: RefusalReasons = {
  FUTURE_DATE: 'วันที่ย้ายต้องไม่เลยวันนี้',
  BEFORE_CURRENT_RESIDENCE: 'วันที่ย้ายต้องไม่ก่อนวันที่เริ่มอยู่บ้านปัจจุบัน',
  ALREADY_LIVES_THERE: 'คนนี้อยู่บ้านหลังนี้อยู่แล้ว',
  DWELLING_NOT_FOUND: 'ไม่พบบ้านที่เลือกแล้ว เลือกบ้านอีกครั้ง',
  VILLAGE_NOT_FOUND: 'ไม่พบหมู่บ้านนี้ในข้อมูลหลัก',
  PERSON_NOT_FOUND: 'เปิดหน้าบุคคลนี้ไม่ได้แล้ว',
  FORBIDDEN: 'บัญชีนี้บันทึกการย้ายให้คนนี้ไม่ได้',
  VALIDATION_ERROR: 'ข้อมูลบางช่องไม่ถูกต้อง',
};

/** Why a new ADL Assessment was refused, as the one save-failure message says it. */
export const ADL_RECORD_REFUSAL: RefusalReasons = {
  FUTURE_DATE: 'วันที่ประเมินต้องไม่เลยวันนี้',
  CRITERIA_VERSION_UNKNOWN: 'ระบบไม่มีเกณฑ์การประเมินฉบับนี้',
  PERSON_NOT_FOUND: 'เปิดหน้าบุคคลนี้ไม่ได้แล้ว',
  FORBIDDEN: 'บัญชีนี้บันทึกการประเมิน ADL ให้คนนี้ไม่ได้',
  VALIDATION_ERROR: 'ข้อมูลบางช่องไม่ถูกต้อง',
};

/** Why marking an ADL Assessment recorded in error was refused. */
export const ADL_MARK_REFUSAL: RefusalReasons = {
  NOT_YOURS_TO_MARK: 'บันทึกว่าผิดพลาดได้เฉพาะผู้บันทึกในวันที่บันทึก หรือเจ้าหน้าที่ สสอ. เท่านั้น',
  ALREADY_IN_ERROR: 'การประเมินนี้ถูกบันทึกว่าผิดพลาดไปแล้ว',
  REASON_REQUIRED: 'ต้องระบุเหตุผล',
  ASSESSMENT_NOT_FOUND: 'ไม่พบการประเมินนี้แล้ว โหลดหน้าใหม่อีกครั้ง',
  PERSON_NOT_FOUND: 'เปิดหน้าบุคคลนี้ไม่ได้แล้ว',
  FORBIDDEN: 'บัญชีนี้บันทึกว่าการประเมินผิดพลาดไม่ได้',
  VALIDATION_ERROR: 'ข้อมูลบางช่องไม่ถูกต้อง',
};

/** Why a Dwelling Correction was refused, as the one save-failure message says it. */
export const DWELLING_CORRECTION_REFUSAL: RefusalReasons = {
  RESIDENTS_CHANGED: 'มีคนย้ายเข้าหรือออกจากบ้านหลังนี้หลังจากเปิดหน้านี้ เปิดหน้านี้ใหม่เพื่อดูรายชื่อล่าสุดก่อนแก้ไข',
  NOTHING_CHANGED: 'ข้อมูลที่กรอกยังเหมือนที่บันทึกไว้ทุกอย่าง',
  VILLAGE_NOT_FOUND: 'ไม่พบหมู่บ้านนี้ในข้อมูลหลัก',
  DWELLING_NOT_FOUND: 'เปิดบ้านหลังนี้ไม่ได้แล้ว',
  FORBIDDEN: 'บัญชีนี้แก้ไขข้อมูลบ้านหลังนี้ไม่ได้',
  VALIDATION_ERROR: 'ข้อมูลบางช่องไม่ถูกต้อง',
};

/** What each open Data Quality Review item about a Dwelling says; the office decides it (#55). */
export const DWELLING_REVIEW_LABEL: Record<DataQualityItemType, string> = {
  village_location_mismatch: 'หมู่บ้านไม่ตรงกับพิกัด รอ สสอ. ทบทวน',
};

/** Why an assignment of a unit was not saved, by the server's refusal code (Spec #4 story 17). */
export const ASSIGNMENT_REFUSAL: RefusalReasons = {
  NOT_UNASSIGNED: 'คนนี้มีหน่วยบริการหลักที่รับผิดชอบแล้ว อาจมีผู้อื่นมอบหมายไปก่อน',
  SERVICE_UNIT_NOT_FOUND: 'ไม่พบหน่วยบริการนี้ในข้อมูลหลัก',
  REASON_REQUIRED: 'ต้องระบุเหตุผลของการมอบหมาย',
  PERSON_NOT_FOUND: 'เปิดรายการของคนนี้ไม่ได้แล้ว โหลดหน้านี้ใหม่',
  FORBIDDEN: 'บัญชีนี้มอบหมายหน่วยไม่ได้',
  VALIDATION_ERROR: 'ข้อมูลบางช่องไม่ถูกต้อง',
};

/** Why a Transfer request was not sent, by the server's refusal code (#20). */
export const TRANSFER_REFUSAL: RefusalReasons = {
  TRANSFER_PENDING: 'มีคำขอโอนของคนนี้รอ สสอ. ตัดสินอยู่แล้ว',
  NOTHING_TO_TRANSFER: 'คนนี้ยังไม่มีหน่วยบริการหลักที่รับผิดชอบให้โอน',
  SAME_UNIT: 'หน่วยที่เลือกเป็นหน่วยบริการหลักที่รับผิดชอบอยู่แล้ว',
  SERVICE_UNIT_NOT_FOUND: 'ไม่พบหน่วยบริการนี้ในข้อมูลหลัก',
  REASON_REQUIRED: 'ต้องระบุเหตุผลที่ขอโอน',
  PERSON_NOT_FOUND: 'เปิดหน้าบุคคลนี้ไม่ได้แล้ว',
  FORBIDDEN: 'บัญชีนี้ขอโอนความรับผิดชอบของคนนี้ไม่ได้',
  VALIDATION_ERROR: 'ข้อมูลบางช่องไม่ถูกต้อง',
};

/** A Caregiver's role (#16); provisional until the Product Owner supplies the list. */
export const CAREGIVER_ROLE_LABEL: Record<CaregiverRole, string> = {
  spouse: 'คู่สมรส',
  child: 'บุตร',
  other_relative: 'ญาติ',
  hired_caregiver: 'ผู้ดูแลที่จ้าง',
  trained_caregiver: 'ผู้ดูแลที่ผ่านการอบรม (CG)',
  neighbour_or_other: 'เพื่อนบ้านหรืออื่น ๆ',
};

/** The declared Medical Device Dependency list (#16); provisional until the Product Owner supplies it. */
export const MEDICAL_DEVICE_LABEL: Record<MedicalDevice, string> = {
  oxygen_concentrator: 'เครื่องผลิตออกซิเจน',
  oxygen_cylinder: 'ถังออกซิเจน',
  home_ventilator: 'เครื่องช่วยหายใจ',
  suction_machine: 'เครื่องดูดเสมหะ',
  air_mattress: 'ที่นอนลม',
  feeding_tube: 'สายให้อาหาร',
  tracheostomy: 'ท่อเจาะคอ',
  peritoneal_dialysis: 'ล้างไตทางช่องท้อง',
  other: 'อุปกรณ์อื่น',
};

/** Why a Care Network change was refused, as the one save-failure message says it (#16). */
export const CARE_NETWORK_REFUSAL: RefusalReasons = {
  CAREGIVER_IN_EFFECT: 'ยังมีผู้ดูแลที่บันทึกไว้ ให้สิ้นสุดการดูแลก่อน',
  ALREADY_RECORDED: 'บันทึกไว้แล้ว',
  ALREADY_ENDED: 'สิ้นสุดไปแล้ว',
  BEFORE_START: 'วันที่สิ้นสุดต้องไม่ก่อนวันที่เริ่ม',
  FUTURE_DATE: 'วันที่ต้องไม่เลยวันนี้',
  MEMBER_NOT_FOUND: 'ไม่พบคนนี้ในเครือข่ายผู้ดูแลแล้ว โหลดหน้าใหม่อีกครั้ง',
  LINKED_PERSON_NOT_FOUND: 'เลือกคนในทะเบียนคนนี้เป็นผู้ดูแลไม่ได้',
  ALREADY_IN_CARE_NETWORK: 'คนนี้เป็นผู้ดูแลอยู่แล้ว',
  PERSON_NOT_FOUND: 'เปิดหน้าบุคคลนี้ไม่ได้แล้ว',
  FORBIDDEN: 'บัญชีนี้บันทึกเครือข่ายผู้ดูแลของคนนี้ไม่ได้',
  VALIDATION_ERROR: 'ข้อมูลบางช่องไม่ถูกต้อง',
};

/** Why a Medical Device Dependency change was refused (#16). */
export const DEVICE_REFUSAL: RefusalReasons = {
  DEVICE_IN_EFFECT: 'ยังมีอุปกรณ์นี้หรืออุปกรณ์อื่นที่บันทึกว่าใช้อยู่',
  ALREADY_RECORDED: 'บันทึกไว้แล้ว',
  ALREADY_ENDED: 'เลิกใช้ไปแล้ว',
  BEFORE_START: 'วันที่เลิกใช้ต้องไม่ก่อนวันที่เริ่มใช้',
  FUTURE_DATE: 'วันที่ต้องไม่เลยวันนี้',
  DEVICE_NOT_FOUND: 'ไม่พบอุปกรณ์นี้แล้ว โหลดหน้าใหม่อีกครั้ง',
  PERSON_NOT_FOUND: 'เปิดหน้าบุคคลนี้ไม่ได้แล้ว',
  FORBIDDEN: 'บัญชีนี้บันทึกอุปกรณ์การแพทย์ของคนนี้ไม่ได้',
  VALIDATION_ERROR: 'ข้อมูลบางช่องไม่ถูกต้อง',
};

/** Why a contact number change was refused (#16). */
export const CONTACT_NUMBER_REFUSAL: RefusalReasons = {
  ALREADY_ENDED: 'เลิกใช้เบอร์นี้ไปแล้ว',
  MEMBER_NOT_FOUND: 'ไม่พบคนนี้ในเครือข่ายผู้ดูแลแล้ว โหลดหน้าใหม่อีกครั้ง',
  NUMBER_NOT_FOUND: 'ไม่พบเบอร์นี้แล้ว โหลดหน้าใหม่อีกครั้ง',
  PERSON_NOT_FOUND: 'เปิดหน้าบุคคลนี้ไม่ได้แล้ว',
  FORBIDDEN: 'บัญชีนี้บันทึกเบอร์ติดต่อของคนนี้ไม่ได้',
  VALIDATION_ERROR: 'เบอร์ต้องเป็นเบอร์โทรศัพท์ไทย 9 หรือ 10 หลัก ขึ้นต้นด้วย 0',
};
