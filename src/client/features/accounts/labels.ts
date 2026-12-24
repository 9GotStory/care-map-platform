import type {
  HeldPermissionSet,
  PermissionSet,
  Role,
  RoleAssignment,
} from '@shared/schemas/access';
import { PENDING_SIGN_IN_DAYS } from '@shared/schemas/accounts';
import type { ErrorCode } from '@shared/schemas/error-code';
import { hasCode, type RefusalReasons } from '@/lib/failure-code';

export const ROLE_LABEL: Record<Role, string> = {
  service_unit_staff: 'เจ้าหน้าที่หน่วยบริการ',
  district_health_office_staff: 'เจ้าหน้าที่ สสอ.',
  system_administrator: 'ผู้ดูแลระบบ',
};

export const PERMISSION_SET_LABEL: Record<HeldPermissionSet, string> = {
  event_coordinator: 'ผู้ประสานเหตุการณ์ภัย',
  registry_steward: 'ผู้ดูแลความถูกต้องของทะเบียน',
  identifier_reveal: 'การเปิดดูเลขเต็ม',
  identifier_search: 'การค้นหาด้วยเลขระบุตัวตน',
  audit_viewer: 'ดูบันทึกการตรวจสอบ',
  module_activation_approver: 'อนุมัติการเปิดใช้โมดูล',
  delivery_reviewer: 'ทบทวนการส่งต่อระหว่างโมดูลที่ค้าง',
  disposition_approver: 'อนุมัติการกำจัดข้อมูล',
};

/** No role brings the set with it; the System Administrator may be the one who holds it (ADR-0041). */
const GRANTED_SEPARATELY = 'ไม่ได้มาพร้อมบทบาทใด ผู้ดูแลระบบก็ต้องเลือกให้จึงจะมีสิทธิ์นี้';

/** What each permission set needs; the server enforces the same rule. */
export const PERMISSION_SET_HINT: Record<PermissionSet, string> = {
  event_coordinator: 'ใช้ได้กับเจ้าหน้าที่ สสอ. เท่านั้น',
  registry_steward: 'ใช้ได้กับเจ้าหน้าที่ สสอ. เท่านั้น',
  identifier_reveal: 'ใช้ได้กับเจ้าหน้าที่หน่วยบริการหรือเจ้าหน้าที่ สสอ.',
  identifier_search: 'ใช้ได้กับเจ้าหน้าที่หน่วยบริการหรือเจ้าหน้าที่ สสอ.',
  audit_viewer: GRANTED_SEPARATELY,
  module_activation_approver: GRANTED_SEPARATELY,
};

export const STATUS_LABEL = { approved: 'ใช้งานได้', suspended: 'ระงับ' } as const;

/** A role as it was recorded, its unit by its ID. */
export function roleText(assignment: RoleAssignment): string {
  return assignment.role === 'service_unit_staff'
    ? `${ROLE_LABEL.service_unit_staff} (${assignment.serviceUnitId})`
    : ROLE_LABEL[assignment.role];
}

const timeFormat = new Intl.DateTimeFormat('th-TH', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Asia/Bangkok',
});

/** A moment as staff in the district read it. */
export function timeText(value: string): string {
  return timeFormat.format(new Date(value));
}

export function lastSignInText(value: string | null): string {
  return value === null ? 'ยังไม่เคยเข้าสู่ระบบ' : timeText(value);
}

/** Why no Service Unit Staff role can be given: there is nothing to check its unit against (#97). */
export const REGISTRY_NOT_ACTIVATED =
  'ทะเบียนไม่ได้เปิดใช้อยู่ จึงบันทึกบทบาทเจ้าหน้าที่หน่วยบริการไม่ได้ ต้องเปิดใช้ทะเบียนที่หน้าการเปิดใช้โมดูลก่อน';

/** Why the server refused an account change, by its code. */
export const ACCOUNT_REFUSAL: RefusalReasons = {
  REFERENCE_NOT_FOUND: `ไม่พบการเข้าสู่ระบบที่มีรหัสอ้างอิงนี้ในช่วง ${PENDING_SIGN_IN_DAYS} วัน ให้เจ้าของบัญชีเข้าสู่ระบบอีกครั้งแล้วแจ้งรหัสที่เห็น`,
  REFERENCE_AMBIGUOUS: 'รหัสอ้างอิงนี้ตรงกับการเข้าสู่ระบบมากกว่าหนึ่งรายการ ให้เจ้าของบัญชีเข้าสู่ระบบอีกครั้ง',
  IDENTITY_ALREADY_BOUND: 'การเข้าสู่ระบบนี้ผูกกับบัญชีอื่นอยู่แล้ว',
  EMAIL_MISMATCH: 'อีเมลไม่ตรงกับการเข้าสู่ระบบของรหัสอ้างอิงนี้',
  EMAIL_NOT_AVAILABLE: 'การเข้าสู่ระบบนี้ไม่มีอีเมลให้ตรวจทาน จึงผูกบัญชีไม่ได้',
  INVALID_ACCESS: 'ชุดสิทธิ์ที่เลือกใช้กับบทบาทนี้ไม่ได้',
  UNKNOWN_SERVICE_UNIT: 'ไม่พบหน่วยบริการที่เลือกในทะเบียน เลือกหน่วยจากรายการอีกครั้ง',
  REGISTRY_NOT_ACTIVATED,
  LAST_SYSTEM_ADMINISTRATOR:
    'ต้องมีผู้ดูแลระบบที่ใช้งานได้อย่างน้อยหนึ่งบัญชี ให้ตั้งผู้ดูแลระบบอีกคนก่อน แล้วจึงถอนบทบาทหรือระงับบัญชีนี้',
  VALIDATION_ERROR: 'ข้อมูลไม่ครบหรือไม่ถูกต้อง',
  FORBIDDEN: 'บัญชีนี้ไม่มีสิทธิ์จัดการบัญชีผู้ใช้',
  NOT_FOUND: 'ไม่พบบัญชีนี้',
};

/** Refusals no edit to the form answers: the remedy is somewhere else, and their reason names it. */
const REMEDY_ELSEWHERE: ReadonlySet<ErrorCode> = new Set([
  'LAST_SYSTEM_ADMINISTRATOR',
  'REGISTRY_NOT_ACTIVATED',
]);

/** SaveFailure's `whenNotSaved` for a refused change: nothing to correct here, or its own words. */
export const correctionHint = (error: unknown): null | undefined =>
  hasCode(error, REMEDY_ELSEWHERE) ? null : undefined;

/** An account read that was refused: says why, then what was not shown. Saves use SaveFailure. */
export function failureText(code: ErrorCode | undefined, outcome: string): string {
  const reason = code ? ACCOUNT_REFUSAL[code] : undefined;
  return reason ? `${reason} ${outcome}` : `${outcome} ลองใหม่อีกครั้ง`;
}
