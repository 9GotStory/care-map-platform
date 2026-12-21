import type {
  FollowUpChannel,
  FollowUpResult,
  FollowUpSort,
  FollowUpState,
  ScreeningAnswer,
} from '@shared/schemas/pm25-follow-up';
import type { RefusalReasons, Refusals } from '@/lib/failure-code';
import { effectiveText } from '@/lib/recorded-by';

/** The four states of a follow-up in words (Spec #3 story 34). None of them says anybody is due. */
export const FOLLOW_UP_WORD: Record<FollowUpState, string> = {
  not_followed_up: 'ยังไม่ได้ติดตาม',
  referral_pending: 'ส่งต่อแล้ว รอผล',
  followed_up: 'ติดตามแล้ว',
  unreachable: 'ติดต่อไม่ได้',
};

export const CHANNEL_WORD: Record<FollowUpChannel, string> = {
  phone: 'โทรศัพท์',
  home_visit: 'เยี่ยมบ้าน',
};

export const RESULT_WORD: Record<FollowUpResult, string> = {
  reached: 'ติดต่อได้',
  unreachable: 'ติดต่อไม่ได้',
};

/** How a follow-up went, in words: "เยี่ยมบ้าน ติดต่อได้". */
export const howText = ({
  channel,
  result,
}: {
  channel: FollowUpChannel;
  result: FollowUpResult;
}) => `${CHANNEL_WORD[channel]} ${RESULT_WORD[result]}`;

/** A saved message: what now stands, and when it took effect (DESIGN.md, Buttons: Messages). */
export const savedText = (what: string, effectiveAt: string, now: number) =>
  `${what} เมื่อ ${effectiveText(effectiveAt, now)}\u00a0น.`;

export const SCREENING_WORD: Record<ScreeningAnswer, string> = {
  yes: 'ใช่',
  no: 'ไม่ใช่',
};

/** What the list's order is, so that none is ever taken for one of urgency (story 35). */
export const ORDER_TEXT: Record<FollowUpSort, string> = {
  place: 'เรียงตามตำบล หมู่บ้าน และชื่อ ไม่ใช่ลำดับความเร่งด่วน',
  longest_ago: 'คนที่ยังไม่ได้ติดตามก่อน แล้วเรียงจากที่ติดตามไว้นานที่สุด ไม่ใช่ลำดับความเร่งด่วน',
  latest: 'เรียงจากที่เพิ่งติดตามล่าสุด แล้วตามด้วยคนที่ยังไม่ได้ติดตาม ไม่ใช่ลำดับความเร่งด่วน',
};

export const NO_UNIT = 'ไม่มีหน่วยรับผิดชอบ';

/** The columns of the list in order; on a phone each row is a card, and these name its lines. */
export const LIST_COLUMNS = {
  person: 'ชื่อและที่อยู่',
  devices: 'อุปกรณ์การแพทย์',
  contact: 'ติดต่อ',
  last: 'ติดตามล่าสุด',
  state: 'สถานะ',
} as const;

/** Refusals of the list that trying again cannot mend. */
export const LIST_REFUSAL: Refusals = {
  FORBIDDEN: 'บัญชีนี้ไม่มีสิทธิ์ดูรายชื่อติดตาม',
  MODULE_NOT_ACTIVATED: 'โมดูลฝุ่น PM2.5 ยังไม่ได้เปิดใช้',
  EPISODE_NOT_FOUND: 'ไม่พบเหตุการณ์ฝุ่น PM2.5 นี้',
  EPISODE_NOT_OPEN: 'เหตุการณ์นี้ไม่ได้เปิดอยู่แล้ว จึงไม่มีรายชื่อให้ติดตาม',
};

/** What a follow-up's values can be refused for, recorded or corrected alike. */
const VALUES_REFUSAL: RefusalReasons = {
  EPISODE_NOT_OPEN: 'เหตุการณ์นี้ไม่ได้เปิดอยู่แล้ว',
  EFFECTIVE_IN_FUTURE: 'วันเวลาที่ติดตามต้องไม่เลยเวลานี้',
  EFFECTIVE_BEFORE_EPISODE: 'วันเวลาที่ติดตามต้องไม่ก่อนยืนยันเหตุการณ์',
  OPTION_NOT_DECLARED: 'รายการที่เลือกไม่อยู่ในรายการที่ใช้อยู่แล้ว',
  SCREENING_NOT_APPROVED: 'ยังไม่มีชุดคำถามคัดกรองที่อนุมัติ',
  SCREENING_NOT_AS_APPROVED: 'ชุดคำถามคัดกรองเปลี่ยนไปแล้ว',
  REFERRAL_DESTINATION_NOT_FOUND: 'ไม่พบปลายทางที่เลือกในข้อมูลหลักแล้ว',
};

/** Why a follow-up was not recorded. */
export const RECORD_REFUSAL: RefusalReasons = {
  ...VALUES_REFUSAL,
  FORBIDDEN: 'บัญชีนี้ไม่มีสิทธิ์บันทึกการติดตาม',
  PERSON_NOT_ON_LIST: 'คนนี้ไม่อยู่ในรายชื่อติดตามที่คุณดูได้แล้ว',
  RECORD_ID_TAKEN: 'ระบบได้รับบันทึกอื่นด้วยรหัสเดียวกัน ปิดแล้วเปิดแผงบันทึกใหม่',
};

/** Why a referral's outcome was not recorded. */
export const OUTCOME_REFUSAL: RefusalReasons = {
  FORBIDDEN: 'บัญชีนี้ไม่มีสิทธิ์บันทึกผลการส่งต่อ',
  FOLLOW_UP_NOT_FOUND: 'ไม่พบบันทึกการติดตามนี้ในข้อมูลที่คุณดูได้แล้ว',
  ALREADY_CORRECTED: 'บันทึกการติดตามนี้ถูกแก้ไขไปแล้ว',
  NOT_REFERRED: 'บันทึกการติดตามนี้ไม่ได้ส่งต่อ',
  OUTCOME_ALREADY_RECORDED: 'มีผู้บันทึกผลการส่งต่อนี้ไปแล้ว',
  OPTION_NOT_DECLARED: 'ผลที่เลือกไม่อยู่ในรายการที่ใช้อยู่แล้ว',
  EFFECTIVE_IN_FUTURE: 'วันเวลาที่ได้ผลต้องไม่เลยเวลานี้',
  EFFECTIVE_BEFORE_REFERRAL: 'วันเวลาที่ได้ผลต้องไม่ก่อนการส่งต่อ',
};

/** Why a correction was not saved. */
export const CORRECTION_REFUSAL: RefusalReasons = {
  ...VALUES_REFUSAL,
  FORBIDDEN: 'บัญชีนี้ไม่มีสิทธิ์แก้ไขบันทึกการติดตาม',
  FOLLOW_UP_NOT_FOUND: 'ไม่พบบันทึกการติดตามนี้ในข้อมูลที่คุณดูได้แล้ว',
  ALREADY_CORRECTED: 'บันทึกนี้ถูกแก้ไขไปแล้ว',
  CORRECTION_ID_TAKEN: 'ระบบได้รับการแก้ไขอื่นด้วยรหัสเดียวกัน ปิดแล้วเปิดแผงแก้ไขใหม่',
  REFERRAL_OUTCOME_RECORDED: 'การส่งต่อนี้บันทึกผลแล้ว จึงเปลี่ยนหรือเอาออกไม่ได้',
};

/** A save that got no answer can be sent again: the same follow-up is recorded once. */
export const SAVE_AGAIN = 'กดบันทึกอีกครั้งได้ ระบบจะบันทึกเพียงครั้งเดียว';
