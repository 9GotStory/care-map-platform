import type { ModuleActivationStatus } from '@shared/schemas/modules';

/** Module Activation Status in words; never told by colour alone. */
export const MODULE_STATUS_LABEL: Record<ModuleActivationStatus, string> = {
  not_activated: 'ยังไม่เปิดใช้',
  activated: 'เปิดใช้แล้ว',
  suspended: 'ระงับชั่วคราว',
  retired: 'ปลดระวาง',
};

const NOT_SAVED = 'ไม่ได้บันทึกการเปลี่ยนแปลงนี้';

const REFUSAL: Record<string, string> = {
  STATUS_CHANGED: 'สถานะของโมดูลนี้เปลี่ยนไประหว่างนี้ โหลดหน้าใหม่เพื่อดูสถานะล่าสุด',
  DECLARATION_VERSION_MISMATCH:
    'คำประกาศการประมวลผลของโมดูลนี้เปลี่ยนฉบับแล้ว โหลดหน้าใหม่แล้วอนุมัติตามฉบับล่าสุด',
  TRANSITION_NOT_ALLOWED: 'สถานะนี้เปลี่ยนไปเป็นสถานะที่เลือกไม่ได้',
  RETIREMENT_NOT_AVAILABLE: 'ยังปลดระวางโมดูลไม่ได้ จนกว่าจะตรวจสอบข้อมูลที่ค้างอยู่ได้',
  VALIDATION_ERROR: 'ข้อมูลไม่ครบหรือไม่ถูกต้อง',
  FORBIDDEN: 'บัญชีนี้ไม่มีสิทธิ์อนุมัติการเปิดใช้โมดูล',
  MODULE_NOT_FOUND: 'ไม่พบโมดูลนี้',
};

/** Says why, then that nothing was saved. Unknown failures, the Audit Log included, only say the latter. */
export function moduleFailureText(code: string | undefined): string {
  const reason = code ? REFUSAL[code] : undefined;
  return reason ? `${reason} ${NOT_SAVED}` : `${NOT_SAVED} ลองใหม่อีกครั้ง`;
}
