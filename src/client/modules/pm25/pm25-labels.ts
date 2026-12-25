import type { AveragingPeriod, ReadingNature } from '@shared/schemas/air-quality';
import type { RegistryEnding } from '@shared/schemas/pm25-monitoring';
import type { RefusalReasons, Refusals } from '@/lib/failure-code';
import { NOT_ACTIVE, REGISTRATION_STATUS_LABEL, VITAL_STATUS_LABEL } from '@/lib/person-labels';
import { effectiveText } from '@/lib/recorded-by';

export const PERIOD_LABEL: Record<AveragingPeriod, string> = {
  '1h': 'เฉลี่ย 1 ชั่วโมง',
  '24h': 'เฉลี่ย 24 ชั่วโมง',
};

/** What a reading's freshness is called, as the server states it. */
export const STATE_LABEL = {
  current: 'ปัจจุบัน',
  stale: 'ข้อมูลไม่เป็นปัจจุบัน',
  unavailable: 'ไม่มีข้อมูล',
} as const;

export const NATURE_LABEL: Record<ReadingNature, string> = {
  satellite_derived: 'ประมาณจากข้อมูลดาวเทียม',
};

export const UNIT = 'มคก./ลบ.ม.';

const figureFormat = new Intl.NumberFormat('th-TH', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

/** A reading's figure, to one decimal place wherever it is shown. */
export const figureOf = (value: number) => figureFormat.format(value);

/** A saved message: what now stands, and when it took effect (DESIGN.md, Buttons: Messages). */
export const savedText = (what: string, effectiveAt: string, now: number) =>
  `${what} เมื่อ ${effectiveText(effectiveAt, now)}\u00a0น.`;

/** Said beside the code of a subdistrict that master data holds no name for. */
export const NO_SUBDISTRICT_NAME = 'ยังไม่บันทึกชื่อตำบล';

/** What an episode is called until an Event Coordinator names it. */
export const UNNAMED_EPISODE = 'ข้อเสนอเหตุการณ์ฝุ่น PM2.5';

/** Said beside a rule that is made up, so that nobody takes it for the health officer's. */
export const SYNTHETIC_RULE = '(เกณฑ์สมมติ ใช้กับข้อมูลจำลองเท่านั้น)';

/** The same, where the full words are already in view. */
export const SYNTHETIC_RULE_SHORT = '(เกณฑ์สมมติ)';

/**
 * Why nothing of the Module is served: it is not Activated, or it is Awaiting Re-approval of
 * a Processing Declaration version nobody has approved yet (ADR-0040).
 */
export const NOT_SERVED = {
  MODULE_NOT_ACTIVATED: 'โมดูลฝุ่น PM2.5 ยังไม่ได้เปิดใช้',
  MODULE_AWAITING_REAPPROVAL: 'โมดูลฝุ่น PM2.5 รออนุมัติคำประกาศฉบับใหม่ จึงยังใช้งานไม่ได้',
} satisfies Refusals;

/** Refusals of a PM2.5 page that trying again cannot mend. */
export const PAGE_REFUSAL: Refusals = {
  FORBIDDEN: 'บัญชีนี้ไม่มีสิทธิ์ดูค่าฝุ่น PM2.5',
  ...NOT_SERVED,
  EPISODE_NOT_FOUND: 'ไม่พบเหตุการณ์ฝุ่น PM2.5 นี้',
  SUBDISTRICT_NOT_FOUND: 'ไม่พบตำบลนี้ในพื้นที่ของระบบ',
};

/** Why nobody can enrol this Person now, where the section does not already say it. */
export const ENROLLING_CLOSED = {
  no_approved_criteria: 'เริ่มการติดตามไม่ได้ เพราะยังไม่มีเกณฑ์ที่อนุมัติ',
  not_eligible: 'เริ่มการติดตามได้เมื่อมีเหตุผลตามเกณฑ์ อายุหรือการตั้งครรภ์อย่างเดียวไม่ใช่เหตุผล',
  person_not_active: `เริ่มการติดตามไม่ได้ เพราะ${NOT_ACTIVE}`,
  person_deceased: 'เริ่มการติดตามไม่ได้ เพราะบันทึกว่าเสียชีวิตแล้ว',
} as const;

/** Why no equipment can be issued to someone whose monitoring is only about to end (#50). */
export const ISSUING_CLOSED = {
  person_not_active: `ให้ยืมไม่ได้ เพราะ${NOT_ACTIVE}`,
  person_deceased: 'ให้ยืมไม่ได้ เพราะบันทึกว่าเสียชีวิตแล้ว',
} as const;

/** What the registry said of a Person that ended their Individual Monitoring (#52). */
export const registryEndingText = (because: RegistryEnding) =>
  because === 'deceased' ? VITAL_STATUS_LABEL.deceased : REGISTRATION_STATUS_LABEL[because];

/** Refusals that any dated form of the section can meet. */
const DATED_FORM_REFUSAL = {
  FUTURE_DATE: 'วันที่ต้องไม่เลยวันนี้',
  PERSON_NOT_FOUND: 'ไม่พบข้อมูลของคนนี้ หรือบัญชีนี้ไม่มีสิทธิ์ดู',
  VALIDATION_ERROR: 'ข้อมูลที่กรอกไม่ถูกต้อง',
  FORBIDDEN: 'บัญชีนี้ไม่มีสิทธิ์ทำรายการนี้',
  ...NOT_SERVED,
} satisfies RefusalReasons;

/** Why the server refused to start or end Individual Monitoring, by its code. */
export const MONITORING_REFUSAL: RefusalReasons = {
  ALREADY_ENROLLED: 'คนนี้อยู่ในการติดตามแล้ว',
  ALREADY_ENDED: 'การติดตามครั้งนี้ยุติไปแล้ว',
  ENROLLMENT_NOT_FOUND: 'ไม่พบการติดตามครั้งนี้แล้ว',
  REASON_NOT_ACCEPTED: 'ใช้เหตุผลนี้ไม่ได้แล้ว อาจเลิกใช้อุปกรณ์ไปแล้ว หรือเกณฑ์เปลี่ยน',
  NO_APPROVED_CRITERIA: 'ยังไม่มีเกณฑ์ที่อนุมัติ',
  PERSON_NOT_ACTIVE: NOT_ACTIVE,
  PERSON_DECEASED: 'บันทึกว่าคนนี้เสียชีวิตแล้ว',
  BEFORE_REASON: 'วันที่เริ่มต้องไม่ก่อนวันที่เริ่มใช้อุปกรณ์ที่อ้างเป็นเหตุผล',
  BEFORE_LAST_END: 'วันที่เริ่มต้องไม่ก่อนวันที่ยุติครั้งก่อน',
  BEFORE_START: 'วันที่ยุติต้องไม่ก่อนวันที่เริ่มติดตาม',
  ...DATED_FORM_REFUSAL,
};

/** Why the server refused to record that equipment was issued, by its code (#50). */
export const ISSUE_REFUSAL: RefusalReasons = {
  NOT_ENROLLED: 'คนนี้ไม่ได้อยู่ในการติดตามรายบุคคลแล้ว',
  PERSON_NOT_ACTIVE: NOT_ACTIVE,
  PERSON_DECEASED: 'บันทึกว่าคนนี้เสียชีวิตแล้ว',
  NO_PRIMARY_RESIDENCE: 'คนนี้ไม่มีที่อยู่ปัจจุบันในทะเบียนแล้ว',
  CHANGED_MEANWHILE: 'ที่อยู่ของคนนี้เปลี่ยนไปแล้ว ตรวจบ้านที่จะให้ยืมอีกครั้ง',
  RECORD_ID_TAKEN: 'การกดครั้งก่อนบันทึกไปแล้ว ค่าที่แก้หลังจากนั้นไม่ได้บันทึก',
  TYPE_NOT_DECLARED: 'อุปกรณ์นี้ไม่อยู่ในรายการแล้ว',
  BEFORE_START: 'วันที่ให้ยืมต้องไม่ก่อนวันที่เริ่มติดตาม',
  ...DATED_FORM_REFUSAL,
};

/** Why the server refused to record that equipment came back, by its code (#50). */
export const RETURN_REFUSAL: RefusalReasons = {
  ALREADY_RETURNED: 'เครื่องนี้บันทึกรับคืนไปแล้ว',
  EQUIPMENT_NOT_FOUND: 'ไม่พบรายการให้ยืมนี้แล้ว',
  BEFORE_ISSUE: 'วันที่รับคืนต้องไม่ก่อนวันที่ให้ยืม',
  ...DATED_FORM_REFUSAL,
};

/** Refusals of the section's read that trying again cannot mend. */
export const SECTION_REFUSAL: Refusals = {
  FORBIDDEN: 'บัญชีนี้ไม่มีสิทธิ์ดูการติดตามรายบุคคล',
  ...NOT_SERVED,
  PERSON_NOT_FOUND: 'ไม่พบข้อมูลของคนนี้ หรือบัญชีนี้ไม่มีสิทธิ์ดู',
};

/** Why the server refused to adjust an episode's area, by its code. */
export const ADJUST_REFUSAL: RefusalReasons = {
  AREA_CHANGED: 'มีคนปรับพื้นที่ไปก่อนแล้ว',
  NOTHING_CHANGED: 'พื้นที่ยังเหมือนเดิม',
  SUBDISTRICT_OUT_OF_SCOPE: 'มีตำบลที่เลือกอยู่นอกพื้นที่ของระบบ',
  VALIDATION_ERROR: 'ข้อมูลที่กรอกไม่ถูกต้อง',
  FORBIDDEN: 'เฉพาะผู้ประสานเหตุการณ์ภัยปรับพื้นที่ได้',
  ...NOT_SERVED,
  EPISODE_NOT_FOUND: 'ไม่พบเหตุการณ์ฝุ่น PM2.5 นี้',
  EPISODE_NOT_OPEN: 'เหตุการณ์นี้ไม่ได้เปิดอยู่แล้ว',
};

/** Why the server refused a decision on a proposal, by its code. */
export const DECISION_REFUSAL: RefusalReasons = {
  SUBDISTRICT_OUT_OF_SCOPE: 'มีตำบลที่เลือกอยู่นอกพื้นที่ของระบบ',
  VALIDATION_ERROR: 'ข้อมูลที่กรอกไม่ถูกต้อง',
  FORBIDDEN: 'เฉพาะผู้ประสานเหตุการณ์ภัยตัดสินข้อเสนอนี้ได้',
  ...NOT_SERVED,
  EPISODE_NOT_FOUND: 'ไม่พบข้อเสนอนี้แล้ว',
  EPISODE_ALREADY_DECIDED: 'ข้อเสนอนี้ตัดสินไปก่อนแล้ว',
};
