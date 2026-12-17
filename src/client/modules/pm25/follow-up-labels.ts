import type {
  FollowUpChannel,
  FollowUpResult,
  FollowUpSort,
  FollowUpState,
} from '@shared/schemas/pm25-follow-up';
import type { Refusals } from '@/lib/failure-code';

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
