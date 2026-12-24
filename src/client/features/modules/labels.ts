import type { ModuleActivationStatus, ReviewKind } from '@shared/schemas/modules';
import type { RefusalReasons } from '@/lib/failure-code';

/** Module Activation Status in words; never told by colour alone. */
export const MODULE_STATUS_LABEL: Record<ModuleActivationStatus, string> = {
  not_activated: 'ยังไม่เปิดใช้',
  activated: 'เปิดใช้แล้ว',
  suspended: 'ระงับชั่วคราว',
  retired: 'ปลดระวาง',
};

/** Each review becoming Activated cites, as its result is named on the screen (ADR-0040). */
export const REVIEW_KIND_LABEL: Record<ReviewKind, string> = {
  purposeAndLegalBasisReview: 'ผลทบทวนวัตถุประสงค์และฐานทางกฎหมาย',
  securityReview: 'ผลทบทวนความปลอดภัย',
  migrationVerification: 'ผลตรวจการย้ายข้อมูล',
};

/** Why the server refused a change of a Module's status, by its code. */
export const MODULE_REFUSAL: RefusalReasons = {
  STATUS_CHANGED: 'สถานะของโมดูลนี้เปลี่ยนไประหว่างนี้ โหลดหน้าใหม่เพื่อดูสถานะล่าสุด',
  DECLARATION_VERSION_MISMATCH:
    'คำประกาศการประมวลผลของโมดูลนี้เปลี่ยนฉบับแล้ว โหลดหน้าใหม่แล้วอนุมัติตามฉบับล่าสุด',
  TRANSITION_NOT_ALLOWED: 'สถานะนี้เปลี่ยนไปเป็นสถานะที่เลือกไม่ได้',
  RETIREMENT_NOT_AVAILABLE: 'ยังปลดระวางโมดูลไม่ได้ จนกว่าจะตรวจสอบข้อมูลที่ค้างอยู่ได้',
  MODULE_HAS_OPEN_EVENT: 'โมดูลนี้มีเหตุการณ์ที่เปิดอยู่ ปิดเหตุการณ์ให้ครบก่อน แล้วจึงระงับได้',
  VALIDATION_ERROR: 'ข้อมูลไม่ครบหรือไม่ถูกต้อง',
  FORBIDDEN: 'บัญชีนี้ไม่มีสิทธิ์อนุมัติการเปิดใช้โมดูล',
  MODULE_NOT_FOUND: 'ไม่พบโมดูลนี้',
};
