import type { RefusalReasons, Refusals } from '@/lib/failure-code';
import { NO_SUBDISTRICT_NAME } from './pm25-labels';

/** What Area-based Protection is called on screen (GLOSSARY.md). */
export const PROTECTION_TITLE = 'มาตรการป้องกันระดับพื้นที่';

/** Where the link at the top of an episode's page leads. */
export const PROTECTION_HEADING_ID = 'protection';

const quantityFormat = new Intl.NumberFormat('th-TH');

/** How much of a measure, always with the unit of its type: "1,500 ชิ้น". */
export const quantityText = ({ quantity, unit }: { quantity: number; unit: string }) =>
  `${quantityFormat.format(quantity)}\u00a0${unit}`;

/** A subdistrict where only words fit; one with no name recorded says so beside its code. */
export const subdistrictText = ({ code, name }: { code: string; name: string | null }) =>
  name === null ? `${code} (${NO_SUBDISTRICT_NAME})` : `ต.${name}`;

/** What was done, how much and where: "แจกหน้ากาก 1,500 ชิ้น ต.…". */
export const doneText = ({
  label,
  subdistrict,
  ...amount
}: {
  label: string;
  quantity: number;
  unit: string;
  subdistrict: { code: string; name: string | null };
}) => `${label} ${quantityText(amount)} ${subdistrictText(subdistrict)}`;

/** Refusals of the section's read that trying again cannot mend. */
export const PROTECTION_REFUSAL: Refusals = {
  FORBIDDEN: 'บัญชีนี้ไม่มีสิทธิ์ดูมาตรการป้องกันระดับพื้นที่',
  MODULE_NOT_ACTIVATED: 'โมดูลฝุ่น PM2.5 ยังไม่ได้เปิดใช้',
  EPISODE_NOT_FOUND: 'ไม่พบเหตุการณ์ฝุ่น PM2.5 นี้',
};

/** Why a Protection Action was not recorded. */
export const RECORD_PROTECTION_REFUSAL: RefusalReasons = {
  FORBIDDEN: 'บัญชีนี้ไม่มีสิทธิ์บันทึกมาตรการระดับพื้นที่',
  MODULE_NOT_ACTIVATED: 'โมดูลฝุ่น PM2.5 ยังไม่ได้เปิดใช้',
  EPISODE_NOT_FOUND: 'ไม่พบเหตุการณ์ฝุ่น PM2.5 นี้',
  EPISODE_NOT_OPEN: 'เหตุการณ์นี้ไม่ได้เปิดอยู่แล้ว',
  SUBDISTRICT_OUT_OF_SCOPE: 'ตำบลที่เลือกอยู่นอกพื้นที่ของระบบ',
  TYPE_NOT_DECLARED: 'มาตรการที่เลือกไม่อยู่ในรายการที่ใช้อยู่แล้ว',
  EFFECTIVE_IN_FUTURE: 'วันเวลาที่ทำต้องไม่เลยเวลานี้',
  EFFECTIVE_BEFORE_EPISODE: 'วันเวลาที่ทำต้องไม่ก่อนยืนยันเหตุการณ์',
  ACTION_ID_TAKEN: 'การกดครั้งก่อนบันทึกไปแล้ว ค่าที่แก้หลังจากนั้นไม่ได้บันทึก',
  VALIDATION_ERROR: 'ข้อมูลที่กรอกไม่ถูกต้อง',
};

/** After a first press that was recorded, though its answer never came. */
export const CHECK_FIRST = 'ปิดแผงนี้แล้วตรวจยอดก่อนบันทึกใหม่';

/** A save that got no answer can be sent again as it was; changed, it would be another action. */
export const SAVE_AGAIN_UNCHANGED = 'กดบันทึกอีกครั้งโดยไม่แก้ค่าได้ ระบบจะบันทึกเพียงครั้งเดียว';
