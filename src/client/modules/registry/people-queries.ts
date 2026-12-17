import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query';
import type { InferResponseType } from 'hono/client';
import type { MarkAdlInError, RecordAdlAssessment } from '@shared/schemas/adl';
import type {
  AddCaregiver,
  AddHealthVolunteer,
  EndFact,
  RecordNone,
  SetPrimaryCaregiver,
} from '@shared/schemas/care-network';
import type { AddContactNumber, EndContactNumber } from '@shared/schemas/contact-number';
import type { DeathConfirmation, DeathCorrection, DeathReport } from '@shared/schemas/death';
import type { AddDevice } from '@shared/schemas/medical-device';
import {
  possibleDuplicatesSchema,
  type DwellingCorrection,
  type PeopleListQuery,
  type PeopleSearch,
  type PossibleDuplicates,
  type RegisterPerson,
  type Relocation,
} from '@shared/schemas/person';
import type { TransferRequest } from '@shared/schemas/transfer';
import {
  dwellingsClient,
  okBody,
  peopleClient,
  READS_ONLY,
  registrationOptionsClient,
} from '@/lib/api';
import type { SearchDraft } from './search-draft';
import { personSectionsKey } from '../person-page-sections';

/** One page of the people list, with what it was asked for: another may stand in for it. */
export type PeoplePage = InferResponseType<(typeof peopleClient)['index']['$get'], 200> & {
  asked: PeopleListQuery;
  name: string | undefined;
  /** When it was read. */
  readAt: string;
};
export type ListedPerson = PeoplePage['people'][number];
export type PersonView = InferResponseType<(typeof peopleClient)[':handle']['$get'], 200>['person'];
export type RegistrationOptions = InferResponseType<
  (typeof registrationOptionsClient)['index']['$get'],
  200
>;

/** The server's refusal or failure code, so the screen can say what happened. */
export class PeopleRequestError extends Error {
  constructor(
    readonly code: string | undefined,
    readonly details?: unknown,
  ) {
    super(code ?? 'UNKNOWN');
  }
}

const unwrap = <R extends { ok: boolean; status: number; json(): Promise<unknown> }>(response: R) =>
  okBody(response, (code, details) => new PeopleRequestError(code, details));

/** Who a refused registration may already be, when that is why it was refused (#14). */
export function possibleDuplicatesIn(failure: unknown): PossibleDuplicates | undefined {
  if (!(failure instanceof PeopleRequestError) || failure.code !== 'POSSIBLE_DUPLICATE') {
    return undefined;
  }
  return possibleDuplicatesSchema.safeParse(failure.details).data;
}

/** The roots of the registry's query keys, so a save can invalidate what it changed. */
export const PEOPLE_KEY = ['people'] as const;
export const PERSON_KEY = ['person'] as const;
export const DWELLINGS_KEY = ['dwellings'] as const;

/**
 * One page of the people list (#19). A name it is kept to goes in the body, never in an
 * address, and what was found by it is forgotten once it is no longer shown.
 */
export const peopleListQueryOptions = (asked: PeopleListQuery, name: string | undefined) =>
  queryOptions({
    queryKey: [...PEOPLE_KEY, asked, name] as const,
    retry: false,
    ...(name === undefined ? {} : { gcTime: 0 }),
    queryFn: async (): Promise<PeoplePage> => {
      const query = { ...asked, page: String(asked.page) };
      const read =
        name === undefined
          ? await unwrap(await peopleClient.index.$get({ query }))
          : await unwrap(await peopleClient.list.$post({ query, json: { name } }));
      return { ...read, asked, name, readAt: new Date().toISOString() };
    },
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
    // Read again, each house has another handle, and the one chosen would look unchosen.
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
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

export type PeopleFound = InferResponseType<(typeof peopleClient)['search']['$post'], 200>;
export type FoundPerson = PeopleFound['people'][number];

/** Looks for Persons in scope (#14). What is looked for goes in the body, never in an address. */
export async function searchPeople(query: PeopleSearch) {
  return unwrap(await peopleClient.search.$post({ json: query }));
}

/**
 * A search and its answer, held by the page so that coming back to it needs no second one.
 * What was looked for is forgotten as soon as the page is left.
 */
export function usePeopleSearch() {
  return useMutation({
    gcTime: 0,
    meta: READS_ONLY,
    mutationFn: async (asked: { searched: SearchDraft; query: PeopleSearch }) => ({
      ...asked,
      found: await searchPeople(asked.query),
    }),
  });
}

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

export type DeathConsequences = InferResponseType<
  (typeof peopleClient)[':handle']['death-consequences']['$get'],
  200
>['consequences'];

/** What confirming the Person's death would end (#21), and the token that says it was shown. */
export const deathConsequencesQueryOptions = (handle: string) =>
  queryOptions({
    queryKey: ['death-consequences', handle] as const,
    retry: false,
    gcTime: 0,
    // Each read is in the Audit Log, and the server refuses a confirmation of an older one.
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    queryFn: async () =>
      unwrap(await peopleClient[':handle']['death-consequences'].$get({ param: { handle } })),
  });

/** Records an unconfirmed report of death (#21): the Vital Status becomes unknown, nothing ends. */
export async function reportDeath(handle: string, report: DeathReport) {
  return unwrap(
    await peopleClient[':handle']['death-report'].$post({ param: { handle }, json: report }),
  );
}

/** Confirms a death for the consequences it was shown with (#21). */
export async function confirmDeath(handle: string, confirmation: DeathConfirmation) {
  return unwrap(
    await peopleClient[':handle'].death.$post({ param: { handle }, json: confirmation }),
  );
}

/** Corrects a mistaken record of death, or a report that was not true (#21): nothing else comes back. */
export async function correctDeath(handle: string, correction: DeathCorrection) {
  return unwrap(
    await peopleClient[':handle']['death-correction'].$post({
      param: { handle },
      json: correction,
    }),
  );
}

export type RestorableItem = NonNullable<PersonView['deathCorrection']>['checklist'][number];

/** Restores one item a mistaken death ended, by the item's own operation (#21; BEH-067). */
export async function restoreItem(handle: string, item: RestorableItem) {
  const operations = peopleClient[':handle']['death-correction'];
  const param = { handle };
  switch (item.kind) {
    case 'residence':
      return unwrap(await operations.residence.$post({ param, json: {} }));
    case 'responsible_unit':
      return unwrap(await operations['responsible-unit'].$post({ param, json: {} }));
    case 'membership':
      return unwrap(
        await operations.membership.$post({
          param,
          json: { vulnerabilityGroup: item.vulnerabilityGroup },
        }),
      );
    case 'supporting_unit':
      return unwrap(
        await operations['supporting-unit'].$post({
          param,
          json: { serviceUnitId: item.unit.serviceUnitId },
        }),
      );
  }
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

/** Adds a Caregiver (#16): named as written, or a Person in reach linked by handle. */
export async function addCaregiver(handle: string, caregiver: AddCaregiver) {
  return unwrap(
    await peopleClient[':handle'].caregivers.$post({ param: { handle }, json: caregiver }),
  );
}

/** Ends a Caregiver from the day stated (#16). */
export async function endCaregiver(handle: string, member: string, end: EndFact) {
  return unwrap(
    await peopleClient[':handle'].caregivers[':member'].end.$post({
      param: { handle, member },
      json: end,
    }),
  );
}

/** Makes a Caregiver the Primary Caregiver from the day stated (#16): whoever was is no longer. */
export async function setPrimaryCaregiver(
  handle: string,
  member: string,
  primary: SetPrimaryCaregiver,
) {
  return unwrap(
    await peopleClient[':handle'].caregivers[':member'].primary.$post({
      param: { handle, member },
      json: primary,
    }),
  );
}

/** Records No Caregiver, an established fact (#16). */
export async function recordNoCaregiver(handle: string, none: RecordNone) {
  return unwrap(
    await peopleClient[':handle']['no-caregiver'].$post({ param: { handle }, json: none }),
  );
}

/** Adds a Health Volunteer, named as written (#16). */
export async function addHealthVolunteer(handle: string, volunteer: AddHealthVolunteer) {
  return unwrap(
    await peopleClient[':handle']['health-volunteers'].$post({
      param: { handle },
      json: volunteer,
    }),
  );
}

/** Ends a Health Volunteer from the day stated (#16). */
export async function endHealthVolunteer(handle: string, member: string, end: EndFact) {
  return unwrap(
    await peopleClient[':handle']['health-volunteers'][':member'].end.$post({
      param: { handle, member },
      json: end,
    }),
  );
}

/** Adds a Medical Device Dependency from the declared list (#16). */
export async function addDevice(handle: string, device: AddDevice) {
  return unwrap(await peopleClient[':handle'].devices.$post({ param: { handle }, json: device }));
}

/** Ends a Medical Device Dependency from the day stated (#16). */
export async function endDevice(handle: string, entry: string, end: EndFact) {
  return unwrap(
    await peopleClient[':handle'].devices[':entry'].end.$post({
      param: { handle, entry },
      json: end,
    }),
  );
}

/** Records No Device, an established fact (#16). */
export async function recordNoDevice(handle: string, none: RecordNone) {
  return unwrap(
    await peopleClient[':handle']['no-device'].$post({ param: { handle }, json: none }),
  );
}

/** Asks the District Health Office to transfer the Person to another unit, with why (#20). */
export async function requestTransfer(handle: string, request: TransferRequest) {
  return unwrap(
    await peopleClient[':handle']['transfer-request'].$post({ param: { handle }, json: request }),
  );
}

/** Adds a contact number: the Person's own, or a member of their Care Network's (#16). */
export async function addContactNumber(handle: string, number: AddContactNumber) {
  return unwrap(
    await peopleClient[':handle']['contact-numbers'].$post({ param: { handle }, json: number }),
  );
}

/** Ends a contact number no longer in use, from the day stated (#16). */
export async function endContactNumber(handle: string, number: string, end: EndContactNumber) {
  return unwrap(
    await peopleClient[':handle']['contact-numbers'][':number'].end.$post({
      param: { handle, number },
      json: end,
    }),
  );
}

/**
 * Reads a Person's page again once their facts changed, with the sections Modules add to it,
 * which rest on those facts, and every list that shows them.
 */
export function usePersonReread(handle: string) {
  const queryClient = useQueryClient();
  return async () => {
    await queryClient.invalidateQueries({ queryKey: personQueryOptions(handle).queryKey });
    // Not waited for: a Module that is slow to answer never holds up a registry form.
    void queryClient.invalidateQueries({ queryKey: personSectionsKey(handle) });
    await queryClient.invalidateQueries({ queryKey: PEOPLE_KEY });
  };
}

/** A change to one Person's facts (#16): what shows them is read again, then `onSaved` runs. */
export function usePersonChange<T>(
  handle: string,
  change: (input: T) => Promise<unknown>,
  onSaved?: () => void,
) {
  const reread = usePersonReread(handle);
  return useMutation({
    mutationFn: change,
    onSuccess: async () => {
      await reread();
      onSaved?.();
    },
  });
}
