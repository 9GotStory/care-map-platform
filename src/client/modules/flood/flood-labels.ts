import { startAfterStatusDetailsSchema } from '@shared/schemas/flood-event';
import { failureDetails, isRefused, type RefusalReasons, type Refusals } from '@/lib/failure-code';
import { thaiDateTimeOfInstant } from '@/lib/thai-date';
import { FloodError, type AreaMovement, type ResponsibleUnit } from './flood-queries';

export const NO_UNIT = 'ไม่มีหน่วยรับผิดชอบ';
export const unitName = (unit: ResponsibleUnit) => (unit.kind === 'unit' ? unit.name : NO_UNIT);

export const villageName = ({ villageNumber, name }: { villageNumber: number; name: string }) =>
  `ม.${villageNumber} ${name}`;

/**
 * Why nothing of the Module is served: it is not Activated, or it is Awaiting Re-approval of
 * a Processing Declaration version nobody has approved yet (ADR-0040).
 */
const NOT_SERVED = {
  MODULE_NOT_ACTIVATED: 'โมดูลน้ำท่วมยังไม่ได้เปิดใช้',
  MODULE_AWAITING_REAPPROVAL: 'โมดูลน้ำท่วมรออนุมัติคำประกาศฉบับใหม่ จึงยังใช้งานไม่ได้',
} satisfies Refusals;

/** Refusals of a Flood page that trying again cannot mend. */
export const PAGE_REFUSAL: Refusals = {
  FORBIDDEN: 'บัญชีนี้ไม่มีสิทธิ์เปิดหน้านี้',
  ...NOT_SERVED,
};

/** The order pins' column, there only while the list is ordered by priority (DESIGN.md). */
export const ORDER_COLUMN = 'ลำดับ';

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

/** Refusals of one event and its history, which is read after it is closed too. */
export const EVENT_REFUSAL: Refusals = {
  ...PAGE_REFUSAL,
  EVENT_NOT_FOUND: 'ไม่พบเหตุการณ์น้ำท่วมนี้',
};

/** Said where the account that declared an event, or changed it, has no name to show. */
export const UNKNOWN_DECLARER = 'ไม่ทราบชื่อผู้ประกาศ';
export const UNKNOWN_CHANGER = 'ไม่ทราบชื่อผู้แก้ไข';

const countFormat = new Intl.NumberFormat('th-TH');
/** A number of people, never parted from its unit at the end of a line. */
export const peopleText = (count: number) => `${countFormat.format(count)}\u00a0คน`;

/** How many people a change of area moved, those awaiting evacuation told apart. */
export const movementText = ({ joining, leaving, leavingAwaiting }: Omit<AreaMovement, 'area'>) =>
  `เข้ารายชื่อ ${peopleText(joining)} · ออกจากรายชื่อ ${peopleText(leaving)}${
    leavingAwaiting > 0 ? ` (กำลังรออพยพ ${peopleText(leavingAwaiting)})` : ''
  }`;

/** Why the server refused a preview or a declaration, by its code. */
export const DECLARE_REFUSAL: RefusalReasons = {
  START_IN_FUTURE: 'เวลาเริ่มเลยเวลาปัจจุบันของระบบ',
  PLACE_NOT_FOUND: 'พื้นที่ที่เลือกไม่อยู่ในข้อมูลหลักแล้ว',
  SUBDISTRICT_WITHOUT_VILLAGES: 'มีตำบลที่ยังไม่บันทึกหมู่บ้านในข้อมูลหลัก',
  VALIDATION_ERROR: 'ข้อมูลที่กรอกไม่ถูกต้อง',
  FORBIDDEN: 'เฉพาะผู้ประสานเหตุการณ์ภัยประกาศเหตุการณ์ได้',
  ...NOT_SERVED,
};

/** Why the server refused an adjustment of an event's area, or its preview, by its code. */
export const ADJUST_REFUSAL: RefusalReasons = {
  ...DECLARE_REFUSAL,
  EVENT_NOT_FOUND: 'ไม่พบเหตุการณ์น้ำท่วมนี้',
  EVENT_CLOSED: 'เหตุการณ์นี้ปิดแล้ว จึงปรับพื้นที่ไม่ได้',
  AREA_CHANGED: 'มีคนปรับพื้นที่ไปก่อนแล้ว',
  NOTHING_CHANGED: 'พื้นที่ยังเหมือนเดิม',
  FORBIDDEN: 'เฉพาะผู้ประสานเหตุการณ์ภัยปรับพื้นที่ได้',
};

const CORRECT_REFUSAL: RefusalReasons = {
  EVENT_NOT_FOUND: 'ไม่พบเหตุการณ์น้ำท่วมนี้',
  EVENT_CLOSED: 'เหตุการณ์นี้ปิดแล้ว จึงแก้ข้อมูลไม่ได้',
  CHANGED_MEANWHILE: 'มีคนแก้ข้อมูลเหตุการณ์ไปก่อนแล้ว',
  NOTHING_CHANGED: 'ชื่อและเวลาเริ่มยังเหมือนเดิม',
  START_AFTER_DECLARED: 'เวลาเริ่มต้องไม่หลังเวลาที่ประกาศเหตุการณ์',
  START_AFTER_STATUS: 'มีสถานะการอพยพที่บันทึกไว้ก่อนเวลาเริ่มนี้',
  VALIDATION_ERROR: 'ข้อมูลที่กรอกไม่ถูกต้อง',
  FORBIDDEN: 'เฉพาะผู้ประสานเหตุการณ์ภัยแก้ข้อมูลเหตุการณ์ได้',
  ...NOT_SERVED,
};

/** Why the server refused a correction, with the time of the recorded status in its way (#33). */
export function correctionReasonsFor(failure: unknown): RefusalReasons {
  const inTheWay = startAfterStatusDetailsSchema.safeParse(failureDetails(failure));
  return inTheWay.success
    ? {
        ...CORRECT_REFUSAL,
        START_AFTER_STATUS: `มีสถานะการอพยพที่บันทึกไว้ตั้งแต่ ${thaiDateTimeOfInstant(inTheWay.data.earliestStatusAt)} เวลาเริ่มต้องไม่หลังจากนั้น`,
      }
    : CORRECT_REFUSAL;
}

/** Whether sending the same change of an event again cannot mend its refusal. */
export const isFinalRefusal = (failure: unknown) => isRefused(failure, LIST_REFUSAL);

/** These reasons, with the open events in the way named when the area overlaps them. */
export const reasonsFor = (
  failure: unknown,
  reasons: RefusalReasons = DECLARE_REFUSAL,
): RefusalReasons =>
  failure instanceof FloodError && failure.overlapping.length > 0
    ? {
        ...reasons,
        AREA_OVERLAPS: `พื้นที่ทับกับเหตุการณ์ที่เปิดอยู่ ${failure.overlapping.map((name) => `“${name}”`).join(', ')} เอาหมู่บ้านที่ซ้ำออกก่อน`,
      }
    : reasons;

/** Refusals of the page that adds someone, and the same of each attempt. */
export const ADD_PAGE_REFUSAL = {
  ...PAGE_REFUSAL,
  FORBIDDEN: 'เฉพาะเจ้าหน้าที่หน่วยบริการและผู้ประสานเหตุการณ์ภัยเพิ่มคนเข้ารายชื่อได้',
  EVENT_NOT_FOUND: 'ไม่พบเหตุการณ์น้ำท่วมนี้',
  EVENT_CLOSED: 'เหตุการณ์นี้ปิดแล้ว จึงเพิ่มคนเข้ารายชื่อไม่ได้',
} as const satisfies Refusals;

/** Why someone was not added, by the server's code. The registry gives its own besides. */
export const ADD_REFUSAL = {
  ...ADD_PAGE_REFUSAL,
  PERSON_NOT_FOUND: 'ไม่พบคนนี้ในความดูแลของคุณแล้ว ค้นหาอีกครั้ง',
  PERSON_DECEASED: 'คนนี้เสียชีวิตแล้ว จึงเพิ่มเข้ารายชื่อไม่ได้',
  REGISTERED_IN_ERROR: 'คนนี้ขึ้นทะเบียนผิดพลาด จึงเพิ่มเข้ารายชื่อไม่ได้',
  OUTSIDE_AREA: 'บ้านที่อยู่ประจำอยู่นอกพื้นที่ของเหตุการณ์ จึงเพิ่มเข้ารายชื่อไม่ได้',
  NO_PRIMARY_RESIDENCE: 'คนนี้ยังไม่มีที่อยู่ในทะเบียน บันทึกที่อยู่ในหน้าบุคคลก่อน',
} as const satisfies RefusalReasons;

/** Why the server refused a status, by its code. The same code can mean another thing to a list. */
export const STATUS_REFUSAL: RefusalReasons = {
  EVENT_NOT_FOUND: 'ไม่พบเหตุการณ์น้ำท่วมนี้',
  EVENT_CLOSED: 'เหตุการณ์นี้ปิดแล้ว จึงบันทึกสถานะไม่ได้',
  PERSON_NOT_FOUND: 'ไม่พบคนนี้ในความดูแลของคุณแล้ว โหลดรายชื่อใหม่',
  PERSON_NOT_ON_LIST: 'คนนี้ไม่อยู่ในรายชื่อของเหตุการณ์แล้ว',
  EVACUATION_LOCATION_NOT_FOUND: 'จุดอพยพที่เลือกไม่อยู่ในรายการแล้ว',
  EFFECTIVE_IN_FUTURE: 'เวลาที่กรอกเลยเวลาปัจจุบันของระบบ',
  EFFECTIVE_BEFORE_START: 'เวลาที่กรอกอยู่ก่อนเหตุการณ์เริ่ม',
  VALIDATION_ERROR: 'ข้อมูลที่กรอกไม่ถูกต้อง',
  FORBIDDEN: 'บัญชีนี้ไม่มีสิทธิ์บันทึกสถานะ',
  ...NOT_SERVED,
};

/** Why the server refused an override or its withdrawal, by its code. */
export const OVERRIDE_REFUSAL: RefusalReasons = {
  EVENT_NOT_FOUND: 'ไม่พบเหตุการณ์น้ำท่วมนี้',
  EVENT_CLOSED: 'เหตุการณ์นี้ปิดแล้ว จึงปรับความสำคัญไม่ได้',
  PERSON_NOT_FOUND: 'ไม่พบคนนี้แล้ว โหลดรายชื่อใหม่',
  PERSON_NOT_ON_LIST: 'คนนี้ไม่อยู่ในรายชื่อของเหตุการณ์แล้ว',
  OVERRIDE_CHANGED: 'มีคนปรับความสำคัญของคนนี้พร้อมกัน โหลดรายชื่อใหม่แล้วดูอีกครั้ง',
  NO_OVERRIDE: 'ไม่มีการปรับที่ใช้อยู่ให้ถอนแล้ว โหลดรายชื่อใหม่',
  NO_PRIORITY_CRITERIA: 'ยังไม่มีเกณฑ์ที่ใช้อยู่ จึงยังไม่มีระดับให้เลือก',
  LEVEL_NOT_IN_CRITERIA: 'เกณฑ์ที่ใช้อยู่ไม่มีระดับนี้',
  VALIDATION_ERROR: 'ข้อมูลที่กรอกไม่ถูกต้อง',
  FORBIDDEN: 'บัญชีนี้ไม่มีสิทธิ์ปรับความสำคัญ',
  ...NOT_SERVED,
};
