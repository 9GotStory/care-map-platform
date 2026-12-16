import type { Context } from 'hono';
import type { DateOfBirth } from '@shared/schemas/person';
import type { AppEnv } from '../../../platform/http/app-env';
import type { Refusal } from '../../../platform/http/refusal';
import { registryAction } from '../people/person-operation';
import { responsibleUnitOf } from '../people/person-repository';
import { PERSON_ACTIONS } from '../permissions';
import { seenToken } from '../seen-token';
import { BORN_IN, findPeople, foundPersonView, type FoundPersonRow } from './found-person';
import { similarNames } from './person-name';

/** Who is about to be registered, as Duplicate Detection compares them (brief decision 2). */
export interface Candidate {
  fullName: string;
  dateOfBirth: DateOfBirth;
  subdistrictCode: string;
}

/** The year of birth, or null when it is unknown. */
function birthYearOf(dateOfBirth: DateOfBirth): string | null {
  if (dateOfBirth.precision === 'date') return dateOfBirth.date.slice(0, 4);
  return dateOfBirth.precision === 'year' ? String(dateOfBirth.year) : null;
}

/**
 * The registered Persons who may be the same individual (GLOSSARY: Duplicate Detection):
 * a similar name, the same birth year and the same subdistrict. One who died, moved out or
 * is Inactive still may; a record that should never have existed is nobody.
 */
export async function possibleDuplicatesOf(
  c: Context<AppEnv>,
  candidate: Candidate,
): Promise<FoundPersonRow[]> {
  const people = await findPeople(c.env.DB, c.var.organizationScope, {
    sql: `vi.subdistrict_code = ? AND r.status <> 'registered_in_error' AND ${BORN_IN}`,
    binds: [candidate.subdistrictCode, birthYearOf(candidate.dateOfBirth)],
  });
  return people.filter((person) => similarNames(person.fullName, candidate.fullName));
}

/**
 * A registration that meets possible duplicates: nothing is saved. Who they may be is shown
 * when in scope; of anyone else only the unit that holds them, once each (#1 story 73). What
 * is shown is recorded first, as any list of Persons is, and the refusal names one of them.
 */
export async function possibleDuplicateRefusal(
  c: Context<AppEnv>,
  matches: readonly FoundPersonRow[],
): Promise<Refusal> {
  const people = matches.filter((row) => row.inScope === 1);
  const others = matches.filter((row) => row.inScope === 0);
  await c.var.audit.record({
    ...registryAction(PERSON_ACTIONS.search),
    outcome: 'granted',
    details: { list: 'possible-duplicates', filters: {}, resultCount: people.length },
  });
  const units = new Map(others.map((row) => [row.serviceUnitId, responsibleUnitOf(row)]));
  return {
    code: 'POSSIBLE_DUPLICATE',
    message: 'The Person may already be registered',
    status: 409,
    // Another unit's Person first: the answer does not say who they are, so the log does.
    target: (others[0] ?? people[0])?.personId,
    details: {
      people: await Promise.all(people.map((row) => foundPersonView(c, row))),
      elsewhere: [...units.values()],
      seen: await seenToken(matches.map((row) => row.personId)),
    },
  };
}
