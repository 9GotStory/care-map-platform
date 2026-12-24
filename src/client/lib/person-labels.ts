import type { CaregiverRole } from '@shared/schemas/care-network';
import type { MedicalDevice } from '@shared/schemas/medical-device';
import type { RecordedAgeSource, RegistrationStatus, VitalStatus } from '@shared/schemas/person';

/**
 * Thai labels for what any Module may show of a Person, said one way on the registry's
 * pages and on a Feature Module's (#28).
 */

/** GLOSSARY's Thai for Registration Status (สถานะการขึ้นทะเบียน). */
export const REGISTRATION_STATUS_LABEL: Record<RegistrationStatus, string> = {
  active: 'อยู่ในทะเบียน',
  inactive: 'พักทะเบียน',
  moved_out: 'ย้ายออกนอกพื้นที่',
  registered_in_error: 'ขึ้นทะเบียนผิดพลาด',
};

/** GLOSSARY's Thai for Vital Status (สถานะการมีชีวิต); unknown is shown as a data-quality tag. */
export const VITAL_STATUS_LABEL: Record<Exclude<VitalStatus, 'unknown'>, string> = {
  alive: 'มีชีวิต',
  deceased: 'เสียชีวิต',
};

/** What is said of a Person who is not Active, alone or before what it rules out (#22). */
export const NOT_ACTIVE = `สถานะของคนนี้ไม่ใช่ “${REGISTRATION_STATUS_LABEL.active}”`;

/** Who stated a Recorded Age, confirmed by the Product Owner (#104). */
export const RECORDED_AGE_SOURCE_LABEL: Record<RecordedAgeSource, string> = {
  the_person: 'เจ้าตัว',
  a_relative: 'ญาติ',
  a_caregiver: 'ผู้ดูแล',
  a_health_volunteer: 'อสม.',
  a_document: 'เอกสาร',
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
