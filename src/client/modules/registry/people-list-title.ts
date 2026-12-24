import { useQuery } from '@tanstack/react-query';
import { sessionQueryOptions } from '@/features/session/queries';
import type { Role } from '@shared/schemas/access';

/**
 * What the people list is called (#112; Product Owner, 2026-12-13): a unit's own people, or for
 * District Health Office Staff, who see the whole district, the registry by its GLOSSARY name.
 */
export const peopleListTitle = (held: readonly Role[]) =>
  held.includes('district_health_office_staff') ? 'ทะเบียนบุคคลกลุ่มเปราะบาง' : 'คนในความดูแล';

/** The people list as this reader's screens name it, the links that lead back to it included. */
export function usePeopleListTitle(): string {
  const { data: session } = useQuery(sessionQueryOptions);
  return peopleListTitle(
    session?.kind === 'signed-in' ? session.roles.map(({ role }) => role) : [],
  );
}
