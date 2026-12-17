import type { DeathSource } from '@shared/schemas/death';
import type { RefusalReasons } from '@/lib/failure-code';
import { PERSON_NOT_ACTIVE } from './people-labels';

/** Thai labels for the declared sources of a death (#1 story 112). */
export const DEATH_SOURCE_LABEL: Record<DeathSource, string> = {
  civil_registration: 'ทะเบียนราษฎร',
  health_facility: 'สถานพยาบาล',
  family_or_health_volunteer: 'ครอบครัวหรือ อสม.',
};

/** "from" a source, where it is one a death was recorded with; a space only where Thai needs one. */
export const fromDeathSource = (source: string | null) =>
  source !== null && source in DEATH_SOURCE_LABEL
    ? `จาก${DEATH_SOURCE_LABEL[source as DeathSource]}`
    : '';

const CHANGED_MEANWHILE = 'มีผู้อื่นแก้สถานะการมีชีวิตของคนนี้ไปก่อน เปิดหน้าบุคคลเพื่อดูสถานะล่าสุด';

/** Why a report of death or a confirmed death was refused, as the one save-failure message says it. */
export const DEATH_REFUSAL: RefusalReasons = {
  CONSEQUENCES_CHANGED:
    'รายการที่จะสิ้นสุดเปลี่ยนไปหลังจากเปิดหน้านี้ รายการที่แสดงตอนนี้เป็นล่าสุดแล้ว ตรวจอีกครั้งก่อนยืนยัน',
  ALREADY_REPORTED: 'มีข่าวการเสียชีวิตของคนนี้บันทึกไว้แล้ว',
  PERSON_DECEASED: 'คนนี้ยืนยันการเสียชีวิตไปแล้ว',
  VITAL_STATUS_CHANGED: CHANGED_MEANWHILE,
  FUTURE_DATE: 'วันที่เสียชีวิตต้องไม่เลยวันนี้',
  BEFORE_BIRTH: 'วันที่เสียชีวิตอยู่ก่อนวันเกิดที่บันทึกไว้ วันใดวันหนึ่งผิด',
  PERSON_NOT_FOUND: 'เปิดหน้าบุคคลนี้ไม่ได้แล้ว',
  FORBIDDEN: 'บัญชีนี้บันทึกการเสียชีวิตของคนนี้ไม่ได้',
  VALIDATION_ERROR: 'ข้อมูลบางช่องไม่ถูกต้อง',
};

/** Why a correction of a death was refused. */
export const DEATH_CORRECTION_REFUSAL: RefusalReasons = {
  NOTHING_TO_CORRECT: 'ไม่มีการเสียชีวิตหรือข่าวการเสียชีวิตให้แก้ไขแล้ว',
  REASON_REQUIRED: 'ต้องระบุเหตุผลที่แก้ไข',
  VITAL_STATUS_CHANGED: CHANGED_MEANWHILE,
  PERSON_NOT_FOUND: 'เปิดหน้าบุคคลนี้ไม่ได้แล้ว',
  FORBIDDEN: 'บัญชีนี้แก้ไขการบันทึกการเสียชีวิตไม่ได้',
  VALIDATION_ERROR: 'ข้อมูลบางช่องไม่ถูกต้อง',
};

/** Why an item a mistaken death ended was not restored. */
export const RESTORE_REFUSAL: RefusalReasons = {
  PERSON_NOT_ACTIVE,
  NOTHING_TO_RESTORE: 'รายการนี้เรียบร้อยไปแล้ว หรือมีข้อมูลใหม่แทนแล้ว',
  PERSON_DECEASED: 'คนนี้ยืนยันการเสียชีวิตไปแล้ว',
  PERSON_NOT_FOUND: 'เปิดหน้าบุคคลนี้ไม่ได้แล้ว',
  FORBIDDEN: 'บัญชีนี้คืนข้อมูลที่สิ้นสุดไม่ได้',
};
