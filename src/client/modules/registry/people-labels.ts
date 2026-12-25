import type { DependencyLevel } from '@shared/modules/adl-criteria';
import type { StoredAdlDataSource } from '@shared/schemas/adl';
import type {
  LevelFilter,
  NoNationalIdReason,
  PeopleSort,
  PersonSection,
  SectionPart,
  Sex,
  SortOrder,
} from '@shared/schemas/person';
import type { RefusalReasons, Refusals } from '@/lib/failure-code';
import { NOT_ACTIVE } from '@/lib/person-labels';

import { UNIT_TRANSFERS_TITLE } from './review-address';

/** Thai labels for the registry's declared lists (#12), confirmed by the Product Owner (#104). */
export const SEX_LABEL: Record<Sex, string> = {
  male: 'ชาย',
  female: 'หญิง',
  unknown: 'ไม่ทราบ',
};

/** The parts of a Person Name (#110; Product Owner, 2026-12-13). */
export const NAME_PART_LABEL = {
  nameTitle: 'คำนำหน้า',
  givenName: 'ชื่อ',
  familyName: 'นามสกุล',
} as const;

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

/** The Dependency Level each provisional ADL band gives (GLOSSARY). */
export const DEPENDENCY_LEVEL_LABEL: Record<DependencyLevel, string> = {
  bed_bound: 'ติดเตียง',
  home_bound: 'ติดบ้าน',
  socially_active: 'ติดสังคม',
};

/** The two ways of having no Dependency Level, told apart (GLOSSARY: Not Assessed, Assessment Unknown). */
export const NO_LEVEL_LABEL = {
  not_assessed: 'ยังไม่ได้ประเมิน',
  unknown: 'ไม่ทราบผลประเมิน',
} as const;

/** What the people list can be kept to by level (#19). */
export const LEVEL_FILTER_LABEL: Record<LevelFilter, string> = {
  ...DEPENDENCY_LEVEL_LABEL,
  ...NO_LEVEL_LABEL,
};

/** What having no Primary Responsible Unit is called, as a value and as a choice. */
export const NO_UNIT = 'ยังไม่มีหน่วยรับผิดชอบ';

/** The order the people list is in, and where those stand of whom it is not known. */
export const PEOPLE_ORDER_TEXT: Record<PeopleSort, Record<SortOrder, string>> = {
  name: { asc: 'เรียงตามชื่อ', desc: 'เรียงตามชื่อ จากท้ายมาต้น' },
  age: {
    asc: 'เรียงตามอายุ น้อยไปมาก คนที่ไม่ทราบอายุอยู่ท้าย',
    desc: 'เรียงตามอายุ มากไปน้อย คนที่ไม่ทราบอายุอยู่ท้าย',
  },
  village: {
    asc: 'เรียงตามตำบลและหมู่บ้าน คนที่ยังไม่บันทึกที่อยู่อยู่ท้าย',
    desc: 'เรียงตามตำบลและหมู่บ้าน จากท้ายมาต้น คนที่ยังไม่บันทึกที่อยู่อยู่ท้าย',
  },
  level: {
    asc: 'เรียงตามระดับพึ่งพิง ติดเตียงก่อน คนที่ยังไม่มีระดับอยู่ท้าย',
    desc: 'เรียงตามระดับพึ่งพิง ติดสังคมก่อน คนที่ยังไม่มีระดับอยู่ท้าย',
  },
};

/** What a person page opened from the people list calls the way back, whatever the list is titled (#112). */
export const BACK_TO_PEOPLE = 'กลับไปรายชื่อ';

/** Why the people list may not be read. */
export const PEOPLE_LIST_REFUSAL: Refusals = {
  FORBIDDEN: 'บัญชีนี้ไม่มีสิทธิ์ดูรายชื่อคนในความดูแล',
};

/** The columns of the people list (#19). */
export const PEOPLE_COLUMNS = {
  name: 'ชื่อ-สกุล',
  age: 'อายุ',
  village: 'หมู่บ้าน ตำบล',
  level: 'ระดับพึ่งพิง',
  devices: 'อุปกรณ์การแพทย์',
  unit: 'หน่วยบริการหลักที่รับผิดชอบ',
} as const;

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
  POSSIBLE_DUPLICATE: 'อาจมีคนนี้ในทะเบียนแล้ว',
  REGISTERED_SINCE: 'มีการลงทะเบียนคนอื่นพร้อมกัน',
  VALIDATION_ERROR: 'ข้อมูลบางช่องไม่ถูกต้อง',
};

/** Why a search for a Person was refused. */
export const SEARCH_REFUSAL: RefusalReasons = {
  VALIDATION_ERROR: 'ข้อมูลที่ใช้ค้นไม่ถูกต้อง',
  FORBIDDEN: 'บัญชีนี้ไม่มีสิทธิ์ค้นหาคนในความดูแล',
};

/** What a change that a death rules out is told (#21). */
export const PERSON_DECEASED = 'คนนี้ยืนยันการเสียชีวิตแล้ว จึงบันทึกเพิ่มไม่ได้';

/** What a change that only an Active registration allows is told (#22). */
export const PERSON_NOT_ACTIVE = `${NOT_ACTIVE} จึงบันทึกไม่ได้ ดูสถานะและสิ่งที่ทำได้ในหน้าบุคคล`;

/** Why a Relocation was refused, as the one save-failure message says it. */
export const RELOCATION_REFUSAL: RefusalReasons = {
  PERSON_DECEASED,
  PERSON_NOT_ACTIVE,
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
  PERSON_DECEASED,
  PERSON_NOT_ACTIVE,
  FUTURE_DATE: 'วันที่ประเมินต้องไม่เลยวันนี้',
  CRITERIA_VERSION_UNKNOWN: 'ระบบไม่มีเกณฑ์การประเมินฉบับนี้',
  PERSON_NOT_FOUND: 'เปิดหน้าบุคคลนี้ไม่ได้แล้ว',
  FORBIDDEN: 'บัญชีนี้บันทึกการประเมิน ADL ให้คนนี้ไม่ได้',
  VALIDATION_ERROR: 'ข้อมูลบางช่องไม่ถูกต้อง',
};

/** Why marking an ADL Assessment recorded in error was refused. */
export const ADL_MARK_REFUSAL: RefusalReasons = {
  NOT_YOURS_TO_MARK: 'บันทึกว่าผิดพลาดได้เฉพาะผู้บันทึกในวันที่บันทึก หรือเจ้าหน้าที่ สสอ. เท่านั้น',
  REGISTERED_IN_ERROR: 'คนนี้ถูกทำเครื่องหมายว่าขึ้นทะเบียนผิดพลาด จึงแก้ข้อมูลไม่ได้',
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

/**
 * Why a decision on a Data Quality Review item was not saved (#55). Where the record
 * changed meanwhile, the view has already been read again when this is said.
 */
export const DECISION_REFUSAL: RefusalReasons = {
  ...DWELLING_CORRECTION_REFUSAL,
  VALUES_CHANGED: 'ข้อมูลบ้านหลังนี้ถูกแก้หลังจากเปิดรายการนี้ ค่าที่แสดงตอนนี้เป็นค่าล่าสุดแล้ว ตรวจอีกครั้งก่อนตัดสิน',
  RESIDENTS_CHANGED:
    'มีคนย้ายเข้าหรือออกจากบ้านหลังนี้หลังจากเปิดรายการนี้ รายชื่อที่แสดงตอนนี้เป็นล่าสุดแล้ว ตรวจอีกครั้งก่อนบันทึก',
  REASON_REQUIRED: 'ต้องระบุเหตุผลของการตัดสิน',
  ITEM_NOT_FOUND: 'เปิดรายการนี้ไม่ได้แล้ว',
  FORBIDDEN: 'บัญชีนี้ตัดสินรายการนี้ไม่ได้',
};

/** Why a Transfer request was not decided, by the server's refusal code (#59). */
export const TRANSFER_DECISION_REFUSAL: RefusalReasons = {
  ...DECISION_REFUSAL,
  PERSON_NOT_ACTIVE,
  PERSON_DECEASED,
  RESPONSIBLE_UNIT_CHANGED: 'หน่วยบริการหลักที่รับผิดชอบเปลี่ยนไปแล้วหลังจากส่งคำขอนี้',
  // Only since a merge: each of the two records had one.
  TRANSFER_PENDING: 'มีคำขอโอนอื่นของคนนี้รอตัดสินอยู่ด้วย ตัดสินคำขอนั้นก่อน',
  FORBIDDEN: 'บัญชีนี้ตัดสินคำขอโอนไม่ได้',
};

/** Why a unit's Transfer request was not withdrawn, by the server's refusal code (#59). */
export const TRANSFER_WITHDRAWAL_REFUSAL: RefusalReasons = {
  ITEM_ALREADY_DECIDED: `คำขอนี้สิ้นสุดไปก่อนแล้ว ดูผลที่ “${UNIT_TRANSFERS_TITLE}”`,
  ITEM_NOT_FOUND: 'ไม่พบคำขอนี้แล้ว โหลดหน้านี้ใหม่อีกครั้ง',
  DISPOSITION_STARTED: 'ข้อมูลของคนนี้เข้าสู่ขั้นตอนการกำจัดข้อมูลแล้ว จึงถอนคำขอไม่ได้',
  REASON_REQUIRED: 'ต้องระบุเหตุผลที่ถอน',
  FORBIDDEN: 'บัญชีนี้ถอนคำขอนี้ไม่ได้',
};

/** Where a recorded address or location came from (#17). */
export const RESIDENCE_SOURCE_LABEL: Partial<Record<string, string>> = {
  registration: 'ตอนลงทะเบียน',
  relocation: 'ตอนย้ายที่พักอาศัย',
  dwelling_correction: 'จากการแก้ไขข้อมูลบ้าน',
};

/** Why an assignment of a unit was not saved, by the server's refusal code (Spec #4 story 17). */
export const ASSIGNMENT_REFUSAL: RefusalReasons = {
  PERSON_NOT_ACTIVE,
  NOT_UNASSIGNED: 'คนนี้มีหน่วยบริการหลักที่รับผิดชอบแล้ว อาจมีผู้อื่นมอบหมายไปก่อน',
  SERVICE_UNIT_NOT_FOUND: 'ไม่พบหน่วยบริการนี้ในข้อมูลหลัก',
  REASON_REQUIRED: 'ต้องระบุเหตุผลของการมอบหมาย',
  PERSON_NOT_FOUND: 'เปิดรายการของคนนี้ไม่ได้แล้ว โหลดหน้านี้ใหม่',
  FORBIDDEN: 'บัญชีนี้มอบหมายหน่วยไม่ได้',
  VALIDATION_ERROR: 'ข้อมูลบางช่องไม่ถูกต้อง',
};

/** Why a Transfer request was not sent, by the server's refusal code (#20). */
export const TRANSFER_REFUSAL: RefusalReasons = {
  PERSON_DECEASED,
  PERSON_NOT_ACTIVE,
  TRANSFER_PENDING: 'มีคำขอโอนของคนนี้รอ สสอ. ตัดสินอยู่แล้ว',
  NOTHING_TO_TRANSFER: 'คนนี้ยังไม่มีหน่วยบริการหลักที่รับผิดชอบให้โอน',
  SAME_UNIT: 'หน่วยที่เลือกเป็นหน่วยบริการหลักที่รับผิดชอบอยู่แล้ว',
  RESPONSIBLE_UNIT_CHANGED: 'หน่วยบริการหลักที่รับผิดชอบเพิ่งเปลี่ยน โหลดหน้านี้ใหม่แล้วตรวจอีกครั้งก่อนบันทึก',
  SERVICE_UNIT_NOT_FOUND: 'ไม่พบหน่วยบริการนี้ในข้อมูลหลัก',
  REASON_REQUIRED: 'ต้องระบุเหตุผลที่ขอโอน',
  // Nothing in the system is left to a unit out of reach (Spec #4 story 108).
  PERSON_NOT_FOUND: 'หน่วยของคุณเปิดหน้าบุคคลนี้ไม่ได้แล้ว ถ้ายังต้องโอน ให้ติดต่อ สสอ. โดยตรง',
  FORBIDDEN: 'บัญชีนี้ขอโอนความรับผิดชอบของคนนี้ไม่ได้',
  VALIDATION_ERROR: 'ข้อมูลบางช่องไม่ถูกต้อง',
};

/** Why the office's own Transfer was not saved (#59). */
export const DIRECT_TRANSFER_REFUSAL: RefusalReasons = {
  ...TRANSFER_REFUSAL,
  TRANSFER_PENDING: 'มีคำขอโอนของคนนี้รอตัดสินอยู่ โหลดหน้านี้ใหม่แล้วตัดสินคำขอนั้นก่อน',
  REASON_REQUIRED: 'ต้องระบุเหตุผลที่โอน',
  PERSON_NOT_FOUND: 'เปิดหน้าบุคคลนี้ไม่ได้แล้ว',
  FORBIDDEN: 'บัญชีนี้โอนความรับผิดชอบของคนนี้ไม่ได้',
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
