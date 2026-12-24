import { useQuery } from '@tanstack/react-query';
import { sessionQueryOptions } from '@/features/session/queries';
import type { Role } from '@shared/schemas/access';

/**
 * What the people list is called (#112; Product Owner, 2026-12-13): a unit's own people, or for
 * District Health Office Staff, who see the whole district, the registry by its GLOSSARY name.
 * A sentence elsewhere that only speaks of the people in care keeps its own words.
 */
const OF_UNIT = {
  title: 'คนในความดูแล',
  /** The name of the table that holds the rows. */
  rows: 'รายชื่อคนในความดูแล',
  nobodyYet: 'ยังไม่มีคนในความดูแล',
};
const OF_DISTRICT: typeof OF_UNIT = {
  title: 'ทะเบียนบุคคลกลุ่มเปราะบาง',
  rows: 'รายชื่อในทะเบียนบุคคลกลุ่มเปราะบาง',
  nobodyYet: 'ยังไม่มีคนในทะเบียนบุคคลกลุ่มเปราะบาง',
};

export const peopleListWords = (held: readonly Role[]) =>
  held.includes('district_health_office_staff') ? OF_DISTRICT : OF_UNIT;

/** The words for this reader, for the list itself and the links that lead back to it. */
export function usePeopleListWords() {
  const { data: session } = useQuery(sessionQueryOptions);
  return peopleListWords(
    session?.kind === 'signed-in' ? session.roles.map(({ role }) => role) : [],
  );
}
