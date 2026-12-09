import type { RoleAssignment } from '@/features/session/queries';

export const ROLE_LABEL = {
  service_unit_staff: 'เจ้าหน้าที่หน่วยบริการ',
  district_health_office_staff: 'เจ้าหน้าที่ สสอ.',
  system_administrator: 'ผู้ดูแลระบบ',
} as const;

export type Role = keyof typeof ROLE_LABEL;
export const ROLES = Object.keys(ROLE_LABEL) as Role[];

export const PERMISSION_SET_LABEL = {
  event_coordinator: 'ผู้ประสานเหตุการณ์ภัย',
  registry_steward: 'ผู้ดูแลความถูกต้องของทะเบียน',
  identifier_reveal: 'การเปิดดูเลขเต็ม',
  identifier_search: 'การค้นหาด้วยเลขระบุตัวตน',
  audit_viewer: 'ดูบันทึกการตรวจสอบ',
} as const;

export type PermissionSet = keyof typeof PERMISSION_SET_LABEL;
export const PERMISSION_SETS = Object.keys(PERMISSION_SET_LABEL) as PermissionSet[];

/** What each permission set needs; the server enforces the same rule. */
export const PERMISSION_SET_HINT: Record<PermissionSet, string> = {
  event_coordinator: 'ใช้ได้กับเจ้าหน้าที่ สสอ. เท่านั้น',
  registry_steward: 'ใช้ได้กับเจ้าหน้าที่ สสอ. เท่านั้น',
  identifier_reveal: 'ใช้ได้กับเจ้าหน้าที่หน่วยบริการหรือเจ้าหน้าที่ สสอ.',
  identifier_search: 'ใช้ได้กับเจ้าหน้าที่หน่วยบริการหรือเจ้าหน้าที่ สสอ.',
  audit_viewer: 'แยกจากผู้ดูแลระบบ ไม่ได้มาพร้อมบทบาทใด',
};

export const STATUS_LABEL = { approved: 'ใช้งานได้', suspended: 'ระงับ' } as const;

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

export function lastSignInText(value: string | null): string {
  return value === null ? 'ยังไม่เคยเข้าสู่ระบบ' : timeFormat.format(new Date(value));
}

const REFUSAL: Record<string, string> = {
  REFERENCE_NOT_FOUND:
    'ไม่พบการเข้าสู่ระบบที่มีรหัสอ้างอิงนี้ในช่วง 30 วัน ให้เจ้าของบัญชีเข้าสู่ระบบอีกครั้งแล้วแจ้งรหัสที่เห็น',
  REFERENCE_AMBIGUOUS: 'รหัสอ้างอิงนี้ตรงกับการเข้าสู่ระบบมากกว่าหนึ่งรายการ ให้เจ้าของบัญชีเข้าสู่ระบบอีกครั้ง',
  IDENTITY_ALREADY_BOUND: 'การเข้าสู่ระบบนี้ผูกกับบัญชีอื่นอยู่แล้ว',
  EMAIL_MISMATCH: 'อีเมลไม่ตรงกับการเข้าสู่ระบบของรหัสอ้างอิงนี้',
  EMAIL_NOT_AVAILABLE: 'การเข้าสู่ระบบนี้ไม่มีอีเมลให้ตรวจทาน จึงผูกบัญชีไม่ได้',
  INVALID_ACCESS: 'ชุดสิทธิ์ที่เลือกใช้กับบทบาทนี้ไม่ได้',
  VALIDATION_ERROR: 'ข้อมูลไม่ครบหรือไม่ถูกต้อง',
  SELF_CHANGE_REFUSED: 'บัญชีของตนเองแก้ไขไม่ได้',
  FORBIDDEN: 'บัญชีนี้ไม่มีสิทธิ์จัดการบัญชีผู้ใช้',
  NOT_FOUND: 'ไม่พบบัญชีนี้',
};

/** Says why, then that nothing happened. Unknown failures, the Audit Log included, only say the latter. */
export function failureText(code: string | undefined, outcome: string): string {
  const reason = code ? REFUSAL[code] : undefined;
  return reason ? `${reason} ${outcome}` : `${outcome} ลองใหม่อีกครั้ง`;
}
