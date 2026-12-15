import type { RefusalReasons, Refusals } from '@/lib/failure-code';
import { FloodError } from './flood-queries';

/** Refusals of a Flood page that trying again cannot mend. */
export const PAGE_REFUSAL: Refusals = {
  FORBIDDEN: 'บัญชีนี้ไม่มีสิทธิ์เปิดหน้านี้',
  MODULE_NOT_ACTIVATED: 'โมดูลน้ำท่วมยังไม่ได้เปิดใช้',
};

/** The columns of an event's list in order; on a phone each row is a card, and these name its lines. */
export const LIST_COLUMNS = {
  person: 'ชื่อและที่อยู่',
  priority: 'ความสำคัญ',
  devices: 'อุปกรณ์การแพทย์',
  caregiver: 'ผู้ดูแลหลัก',
  plan: 'จุดอพยพตามแผน',
  status: 'สถานะการอพยพ',
} as const;

/** Refusals of an event's list. */
export const LIST_REFUSAL: Refusals = {
  ...PAGE_REFUSAL,
  EVENT_NOT_FOUND: 'ไม่พบเหตุการณ์น้ำท่วมนี้',
  EVENT_CLOSED: 'เหตุการณ์นี้ปิดแล้ว จึงไม่มีรายชื่อให้ติดตาม',
};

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
