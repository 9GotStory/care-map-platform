import type { AveragingPeriod, ReadingNature } from '@shared/schemas/air-quality';
import type { RefusalReasons, Refusals } from '@/lib/failure-code';

export const PERIOD_LABEL: Record<AveragingPeriod, string> = {
  '1h': 'เฉลี่ย 1 ชั่วโมง',
  '24h': 'เฉลี่ย 24 ชั่วโมง',
};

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

/** What an episode is called until an Event Coordinator names it. */
export const UNNAMED_EPISODE = 'ข้อเสนอเหตุการณ์ฝุ่น PM2.5';

/** Said beside a rule that is made up, so that nobody takes it for the health officer's. */
export const SYNTHETIC_RULE = '(เกณฑ์สมมติ ใช้กับข้อมูลจำลองเท่านั้น)';

/** Refusals of a PM2.5 page that trying again cannot mend. */
export const PAGE_REFUSAL: Refusals = {
  FORBIDDEN: 'บัญชีนี้ไม่มีสิทธิ์ดูค่าฝุ่น PM2.5',
  MODULE_NOT_ACTIVATED: 'โมดูลฝุ่น PM2.5 ยังไม่ได้เปิดใช้',
  EPISODE_NOT_FOUND: 'ไม่พบเหตุการณ์ฝุ่น PM2.5 นี้',
};

/** Why the server refused a decision on a proposal, by its code. */
export const DECISION_REFUSAL: RefusalReasons = {
  SUBDISTRICT_OUT_OF_SCOPE: 'มีตำบลที่เลือกอยู่นอกพื้นที่ของระบบ',
  VALIDATION_ERROR: 'ข้อมูลที่กรอกไม่ถูกต้อง',
  FORBIDDEN: 'เฉพาะผู้ประสานเหตุการณ์ภัยตัดสินข้อเสนอนี้ได้',
  MODULE_NOT_ACTIVATED: 'โมดูลฝุ่น PM2.5 ยังไม่ได้เปิดใช้',
  EPISODE_NOT_FOUND: 'ไม่พบข้อเสนอนี้แล้ว',
  EPISODE_ALREADY_DECIDED: 'ข้อเสนอนี้ตัดสินไปก่อนแล้ว',
};
