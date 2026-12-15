import type { RefusalReasons } from '@/lib/failure-code';
import { FloodError } from './flood-queries';

/** Refusals of a Flood page that trying again cannot mend. */
export const PAGE_REFUSAL: Partial<Record<string, string>> = {
  FORBIDDEN: 'บัญชีนี้ไม่มีสิทธิ์เปิดหน้านี้',
  MODULE_NOT_ACTIVATED: 'โมดูลน้ำท่วมยังไม่ได้เปิดใช้',
};

/** Where an Event Coordinator declares a Flood Event. */
export const DECLARE_PATH = '/flood/declare';

/** Why the server refused a preview or a declaration, by its code. */
export const DECLARE_REFUSAL: RefusalReasons = {
  START_IN_FUTURE: 'เวลาเริ่มเลยเวลาปัจจุบันของระบบ',
  PLACE_NOT_FOUND: 'พื้นที่ที่เลือกไม่อยู่ในข้อมูลหลักแล้ว',
  SUBDISTRICT_WITHOUT_VILLAGES: 'มีตำบลที่ยังไม่บันทึกหมู่บ้านในข้อมูลหลัก',
  VALIDATION_ERROR: 'ข้อมูลที่กรอกไม่ถูกต้อง',
  FORBIDDEN: 'เฉพาะผู้ประสานเหตุการณ์ภัยประกาศเหตุการณ์ได้',
  MODULE_NOT_ACTIVATED: 'โมดูลน้ำท่วมยังไม่ได้เปิดใช้',
};

/** The reasons above, with the open events in the way named when the area overlaps them. */
export const reasonsFor = (failure: unknown): RefusalReasons =>
  failure instanceof FloodError && failure.overlapping.length > 0
    ? {
        ...DECLARE_REFUSAL,
        AREA_OVERLAPS: `พื้นที่ทับกับเหตุการณ์ที่เปิดอยู่ ${failure.overlapping.map((name) => `“${name}”`).join(', ')} เอาหมู่บ้านที่ซ้ำออกก่อน`,
      }
    : DECLARE_REFUSAL;
