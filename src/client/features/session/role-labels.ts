import type { User, UserAccountStatus } from '@shared/schemas/session';

export const ROLE_LABELS = {
  district_health_office_staff: 'เจ้าหน้าที่ สสอ.',
  service_unit_staff: 'เจ้าหน้าที่หน่วยบริการ',
} satisfies Record<NonNullable<User['role']>, string>;

export const SYSTEM_ADMINISTRATOR_LABEL = 'ผู้ดูแลระบบ';

/** What the person is, in the words of the glossary: their role, the administrator's mark, or both. */
export function roleLabels({ role, isSystemAdministrator }: User): string[] {
  return [
    ...(role ? [ROLE_LABELS[role]] : []),
    ...(isSystemAdministrator ? [SYSTEM_ADMINISTRATOR_LABEL] : []),
  ];
}

/** The same for an account in a list, which also says when it is closed. */
export function accountLabels(account: User & { status: UserAccountStatus }): string[] {
  return [...roleLabels(account), ...(account.status === 'closed' ? ['บัญชีปิดแล้ว'] : [])];
}
