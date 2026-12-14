import { queryOptions } from '@tanstack/react-query';
import type { InferResponseType } from 'hono/client';
import type { MarkAdlInError, RecordAdlAssessment } from '@shared/schemas/adl';
import type { DwellingCorrection, RegisterPerson, Relocation } from '@shared/schemas/person';
import { dwellingsClient, okBody, peopleClient, registrationOptionsClient } from '@/lib/api';

export type PeoplePage = InferResponseType<(typeof peopleClient)['index']['$get'], 200>;
export type ListedPerson = PeoplePage['people'][number];
export type PersonView = InferResponseType<(typeof peopleClient)[':handle']['$get'], 200>['person'];
export type RegistrationOptions = InferResponseType<
  (typeof registrationOptionsClient)['index']['$get'],
  200
>;

/** The server's refusal or failure code, so the screen can say what happened. */
export class PeopleRequestError extends Error {
  constructor(readonly code: string | undefined) {
    super(code ?? 'UNKNOWN');
  }
}

const unwrap = <R extends { ok: boolean; status: number; json(): Promise<unknown> }>(response: R) =>
  okBody(response, (code) => new PeopleRequestError(code));

/** The roots of the registry's query keys, so a save can invalidate what it changed. */
export const PEOPLE_KEY = ['people'] as const;
export const PERSON_KEY = ['person'] as const;
export const DWELLINGS_KEY = ['dwellings'] as const;

export const peoplePageQueryOptions = (page: number) =>
  queryOptions({
    queryKey: [...PEOPLE_KEY, page] as const,
    retry: false,
    queryFn: async () => unwrap(await peopleClient.index.$get({ query: { page: String(page) } })),
  });

/** A person page, by its session-bound handle; held no longer than it is shown. */
export const personQueryOptions = (handle: string) =>
  queryOptions({
    queryKey: [...PERSON_KEY, handle] as const,
    retry: false,
    gcTime: 0,
    queryFn: async () =>
      (await unwrap(await peopleClient[':handle'].$get({ param: { handle } }))).person,
  });

export type VillageDwelling = InferResponseType<
  (typeof dwellingsClient)['index']['$get'],
  200
>['dwellings'][number];

/** The Dwellings of a village where someone in scope lives, to choose from (#17). */
export const villageDwellingsQueryOptions = (village: string) =>
  queryOptions({
    queryKey: [...DWELLINGS_KEY, village] as const,
    retry: false,
    gcTime: 0,
    queryFn: async () =>
      (await unwrap(await dwellingsClient.index.$get({ query: { village } }))).dwellings,
  });

export type DwellingView = InferResponseType<
  (typeof dwellingsClient)[':handle']['$get'],
  200
>['dwelling'];

/** A Dwelling as its correction shows it: the address and who lives there (#17). */
export const dwellingQueryOptions = (handle: string) =>
  queryOptions({
    queryKey: [...DWELLINGS_KEY, 'one', handle] as const,
    retry: false,
    gcTime: 0,
    queryFn: async () =>
      (await unwrap(await dwellingsClient[':handle'].$get({ param: { handle } }))).dwelling,
  });

export const registrationOptionsQueryOptions = queryOptions({
  queryKey: ['registration-options'] as const,
  retry: false,
  queryFn: async () => unwrap(await registrationOptionsClient.index.$get()),
});

export async function registerPerson(input: RegisterPerson) {
  return unwrap(await peopleClient.index.$post({ json: input }));
}

/** Records a Relocation (#17): the next Residence begins; the Primary Responsible Unit stays. */
export async function relocatePerson(handle: string, relocation: Relocation) {
  return unwrap(
    await peopleClient[':handle'].relocation.$post({ param: { handle }, json: relocation }),
  );
}

/** Records a Dwelling Correction for the residents it was shown with (#17). */
export async function correctDwelling(handle: string, correction: DwellingCorrection) {
  return unwrap(
    await dwellingsClient[':handle'].correction.$post({ param: { handle }, json: correction }),
  );
}

/** Records a new ADL Assessment (#15): the level and memberships follow it on the server. */
export async function recordAdlAssessment(handle: string, assessment: RecordAdlAssessment) {
  return unwrap(
    await peopleClient[':handle']['adl-assessments'].$post({
      param: { handle },
      json: assessment,
    }),
  );
}

/** Marks one ADL Assessment recorded in error, with why (#15): it stops counting. */
export async function markAdlInError(handle: string, assessment: string, mark: MarkAdlInError) {
  return unwrap(
    await peopleClient[':handle']['adl-assessments'][':assessment'].error.$post({
      param: { handle, assessment },
      json: mark,
    }),
  );
}
