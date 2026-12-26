import type { User } from '@shared/schemas/session';

const ROLE_LABELS = {
  district_health_office_staff: 'เจ้าหน้าที่ สสอ.',
} satisfies Record<NonNullable<User['role']>, string>;

/** What the person is, in the words of the glossary: their role, the administrator's mark, or both. */
export function roleLabels({ role, isSystemAdministrator }: User): string[] {
  return [...(role ? [ROLE_LABELS[role]] : []), ...(isSystemAdministrator ? ['ผู้ดูแลระบบ'] : [])];
}
