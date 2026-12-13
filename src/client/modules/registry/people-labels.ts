import type { DependencyLevel } from '@shared/modules/adl-criteria';
import type {
  NoNationalIdReason,
  PersonSection,
  RecordedAgeSource,
  RegistrationStatus,
  Sex,
  VitalStatus,
} from '@shared/schemas/person';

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

/** What a refused or failed registration says, by the server's code. */
export function registrationFailureText(code: string | undefined): string {
  switch (code) {
    case 'FUTURE_DATE':
      return 'บันทึกไม่สำเร็จ: วันที่ต้องไม่เลยวันนี้';
    case 'NO_REGISTRY_REASON':
      return 'บันทึกไม่สำเร็จ: ผลการประเมินนี้ยังไม่มีเหตุให้อยู่ในทะเบียน';
    case 'VILLAGE_NOT_FOUND':
      return 'บันทึกไม่สำเร็จ: ไม่พบหมู่บ้านนี้ในข้อมูลหลัก';
    case 'SERVICE_UNIT_NOT_FOUND':
      return 'บันทึกไม่สำเร็จ: ไม่พบหน่วยบริการนี้ในข้อมูลหลัก';
    case 'RESPONSIBLE_UNIT_REQUIRED':
      return 'บันทึกไม่สำเร็จ: เลือกหน่วยบริการหลักที่รับผิดชอบ หรือ “ยังไม่มีหน่วยรับผิดชอบ”';
    case 'NOT_YOUR_UNIT':
    case 'FORBIDDEN':
      return 'บันทึกไม่สำเร็จ: บัญชีนี้ลงทะเบียนให้หน่วยนี้ไม่ได้';
    case 'VALIDATION_ERROR':
      return 'บันทึกไม่สำเร็จ: ข้อมูลบางช่องไม่ถูกต้อง ตรวจแล้วลองอีกครั้ง';
    default:
      return 'บันทึกไม่สำเร็จ ยังไม่มีการลงทะเบียน ลองอีกครั้ง';
  }
}
