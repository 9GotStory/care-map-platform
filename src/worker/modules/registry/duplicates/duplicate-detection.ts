import type { Context } from 'hono';
import type { DateOfBirth, PossibleDuplicates } from '@shared/schemas/person';
import type { AppEnv } from '../../../platform/http/app-env';
import { refuse } from '../../../platform/http/refusal';
import { registryAction } from '../people/person-operation';
import { responsibleUnitOf } from '../people/person-repository';
import { PERSON_ACTIONS } from '../permissions';
import { seenToken } from '../seen-token';
import {
  findPeopleAnywhere,
  foundPersonView,
  maybeBornIn,
  nobodyElseStatement,
  type FoundPersonRow,
} from './found-person';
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

/** Who a new Person may be, and the statement that refuses to save once someone else may. */
export interface DuplicateCheck {
  matches: FoundPersonRow[];
  nobodyElse: D1PreparedStatement;
}

/**
 * The registered Persons who may be the same individual (GLOSSARY: Duplicate Detection):
 * a similar name, the same birth year and the same subdistrict. One who died, moved out or
 * is Inactive still may; a record that should never have existed is nobody.
 */
export async function checkForDuplicates(
  c: Context<AppEnv>,
  candidate: Candidate,
): Promise<DuplicateCheck> {
  const born = maybeBornIn(birthYearOf(candidate.dateOfBirth));
  const condition = {
    sql: `vi.subdistrict_code = ? AND r.status <> 'registered_in_error' AND ${born.sql}`,
    binds: [candidate.subdistrictCode, ...born.binds],
  };
  const people = await findPeopleAnywhere(c.env.DB, c.var.organizationScope, condition);
  return {
    matches: people.filter((person) => similarNames(person.fullName, candidate.fullName)),
    nobodyElse: nobodyElseStatement(c.env.DB, condition, people),
  };
}

const digestOf = (matches: readonly FoundPersonRow[]) =>
  seenToken(matches.map((row) => row.personId));

/** Whether `seen` is what this session was answered with for these very matches. */
export async function wereShown(
  c: Context<AppEnv>,
  matches: readonly FoundPersonRow[],
  seen: string | undefined,
): Promise<boolean> {
  if (seen === undefined) return false;
  return (await c.var.handles.resolve('possible-duplicates', seen)) === (await digestOf(matches));
}

/**
 * Answers a registration that meets possible duplicates: nothing is saved. Who they may be
 * is shown when in scope; of anyone else only the unit that holds them, once each (#1 story
 * 73). Both what is shown and the refusal, which names one of them, are recorded first.
 */
export async function refuseAsPossibleDuplicate(
  c: Context<AppEnv>,
  matches: readonly FoundPersonRow[],
) {
  const people = matches.filter((row) => row.inScope === 1);
  const others = matches.filter((row) => row.inScope === 0);
  await c.var.audit.record({
    ...registryAction(PERSON_ACTIONS.search),
    outcome: 'granted',
    details: { list: 'possible-duplicates', filters: {}, resultCount: people.length },
  });
  const units = new Map(others.map((row) => [row.serviceUnitId, responsibleUnitOf(row)]));
  c.header('Cache-Control', 'no-store');
  return refuse(c, registryAction(PERSON_ACTIONS.register), {
    code: 'POSSIBLE_DUPLICATE',
    message: 'The Person may already be registered',
    status: 409,
    // Another unit's Person first: the answer does not say who they are, so the log does.
    target: (others[0] ?? people[0])?.personId,
    details: {
      people: await Promise.all(people.map((row) => foundPersonView(c, row))),
      elsewhere: [...units.values()],
      // Sealed, so that another unit's Person is never recognised by it on another page.
      seen: await c.var.handles.issue('possible-duplicates', await digestOf(matches)),
    } satisfies PossibleDuplicates,
  });
}
