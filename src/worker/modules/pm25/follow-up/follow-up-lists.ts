/** One option of a declared list: the code a record keeps, and the words staff choose it by. */
export interface DeclaredOption {
  code: string;
  label: string;
}

/**
 * What a follow-up records by choice, never in free text (Spec #3 story 46): the advice given,
 * the measures provided, and what became of a referral. Declared in versions, as criteria are;
 * their content is the health officer's and the Product Owner's to settle (Spec #3, Further
 * Notes).
 */
export interface FollowUpLists {
  version: string;
  /** Made up, for use with Synthetic Data only. */
  synthetic: boolean;
  advice: readonly DeclaredOption[];
  measures: readonly DeclaredOption[];
  referralOutcomes: readonly DeclaredOption[];
}

/** Lists to build and test with, until real ones are settled (Product Owner, 2026-12-21, #47). */
export const SYNTHETIC_FOLLOW_UP_LISTS_1: FollowUpLists = {
  version: 'follow-up-lists-synthetic-1',
  synthetic: true,
  advice: [
    { code: 'stay_indoors', label: 'อยู่ในอาคาร ปิดประตูหน้าต่าง' },
    { code: 'wear_mask', label: 'สวมหน้ากากเมื่อออกนอกอาคาร' },
    { code: 'avoid_exertion', label: 'งดออกแรงกลางแจ้ง' },
    { code: 'device_ready', label: 'เตรียมอุปกรณ์การแพทย์และไฟฟ้าสำรองให้พร้อม' },
    { code: 'contact_unit', label: 'ติดต่อหน่วยบริการเมื่ออาการผิดปกติ' },
  ],
  measures: [
    { code: 'masks', label: 'แจกหน้ากาก' },
    { code: 'clean_air_room', label: 'แนะนำห้องปลอดฝุ่น' },
    { code: 'leaflet', label: 'ให้เอกสารคำแนะนำ' },
  ],
  referralOutcomes: [
    { code: 'attended', label: 'ได้รับบริการแล้ว' },
    { code: 'did_not_attend', label: 'ไม่ได้ไปรับบริการ' },
    { code: 'declined', label: 'ปฏิเสธการส่งต่อ' },
  ],
};

/** The lists this Module records by. */
export const FOLLOW_UP_LISTS = SYNTHETIC_FOLLOW_UP_LISTS_1;

/** Whether every code is one of these options. */
export const allDeclared = (codes: readonly string[], options: readonly DeclaredOption[]) =>
  codes.every((code) => options.some((option) => option.code === code));
