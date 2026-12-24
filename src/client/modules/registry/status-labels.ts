import type { RefusalReasons } from '@/lib/failure-code';
import { NOT_ACTIVE, REGISTRATION_STATUS_LABEL } from '@/lib/person-labels';
import { PERSON_DECEASED, REGISTRATION_REFUSAL, RELOCATION_REFUSAL } from './people-labels';
import type { PersonView } from './people-queries';

export type StatusOperation = PersonView['statusChangesOffered'][number];

/** The reversal of Registered in Error, as a thing that was done. */
export const ERROR_REVERSAL = 'ยกเลิกการทำเครื่องหมายผิดพลาด';

/** What was done, where the status that followed does not say it by itself (#22). */
export const STATUS_OPERATION_LABEL: Partial<Record<StatusOperation, string>> = {
  return_to_active: 'กลับเข้าทะเบียน',
  error_reversal: ERROR_REVERSAL,
};

const CHANGED_MEANWHILE = 'มีผู้อื่นแก้สถานะหรือข้อมูลของคนนี้ไปก่อน เปิดหน้าบุคคลเพื่อดูข้อมูลล่าสุด';

/** Why a change of Registration Status was refused, as the one save-failure message says it. */
export const STATUS_REFUSAL: RefusalReasons = {
  REASON_REQUIRED: 'ต้องระบุเหตุผล',
  FUTURE_DATE: 'วันที่ต้องไม่เลยวันนี้',
  BEFORE_CURRENT_STATUS: 'วันที่อยู่ก่อนวันที่สถานะปัจจุบันเริ่มมีผล',
  BEFORE_MEMBERSHIP_ENDED: 'วันที่อยู่ก่อนวันที่กลุ่มเปราะบางสิ้นสุด',
  MEMBERSHIP_IN_EFFECT: 'คนนี้ยังอยู่ในกลุ่มเปราะบาง',
  TEMPORARY_REASON_STANDS: 'คนนี้ยังมีเหตุผลชั่วคราวจากโมดูลอื่นให้อยู่ในทะเบียน',
  PERSON_NOT_ACTIVE: `${NOT_ACTIVE} แล้ว`,
  PERSON_DECEASED,
  REGISTRATION_STATUS_CHANGED: CHANGED_MEANWHILE,
  REGISTERED_IN_ERROR: 'คนนี้ถูกทำเครื่องหมายว่าขึ้นทะเบียนผิดพลาดแล้ว',
  NOT_REGISTERED_IN_ERROR: 'คนนี้ไม่ได้ถูกทำเครื่องหมายว่าขึ้นทะเบียนผิดพลาดแล้ว',
  CONSEQUENCES_CHANGED: 'ข้อมูลของคนนี้เปลี่ยนไปหลังจากเปิดหน้านี้ รายการที่แสดงตอนนี้เป็นล่าสุดแล้ว ตรวจอีกครั้งก่อนยืนยัน',
  PERSON_NOT_FOUND: 'เปิดหน้าบุคคลนี้ไม่ได้แล้ว',
  FORBIDDEN: 'บัญชีนี้เปลี่ยนสถานะของคนนี้ไม่ได้',
  VALIDATION_ERROR: 'ข้อมูลบางช่องไม่ถูกต้อง',
};

/** Why a Return to Active was refused: it also checks again what a registration needs. */
export const RETURN_REFUSAL: RefusalReasons = {
  ...RELOCATION_REFUSAL,
  ...REGISTRATION_REFUSAL,
  ...STATUS_REFUSAL,
  ALREADY_ACTIVE: `สถานะของคนนี้เป็น “${REGISTRATION_STATUS_LABEL.active}” แล้ว`,
  DWELLING_REQUIRED: 'ต้องระบุว่าตอนนี้อยู่ที่ไหน',
  RESIDENCE_IN_EFFECT: CHANGED_MEANWHILE,
  RESPONSIBLE_UNIT_IN_EFFECT: CHANGED_MEANWHILE,
};

/** Why an item of the checklist of someone who moved out was not ended. */
export const END_REFUSAL: RefusalReasons = {
  NOTHING_TO_END: 'รายการนี้สิ้นสุดไปแล้ว หรือคนนี้กลับเข้าทะเบียนแล้ว',
  PERSON_DECEASED,
  PERSON_NOT_FOUND: 'เปิดหน้าบุคคลนี้ไม่ได้แล้ว',
  FORBIDDEN: 'บัญชีนี้สิ้นสุดรายการนี้ไม่ได้',
};
