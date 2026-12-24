import { FLOOD_MODULE } from '@shared/modules/flood';
import {
  EVACUATION_STATUSES,
  statusChangedDetailsSchema,
  type EvacuationStatusView,
  type RecordEvacuationStatus,
} from '@shared/schemas/evacuation-status';
import {
  overlapDetailsSchema,
  type AdjustFloodArea,
  type CorrectFloodEvent,
  type DeclareFloodEvent,
  type EventListQuery,
  type FloodArea,
} from '@shared/schemas/flood-event';
import type {
  RecordPriorityOverride,
  WithdrawPriorityOverride,
} from '@shared/schemas/evacuation-priority';
import type { RegisterInEmergency } from '@shared/schemas/person';
import { queryOptions } from '@tanstack/react-query';
import type { InferResponseType } from 'hono/client';
import {
  evacuationStatusClient,
  floodEnrollmentClient,
  floodEventChangesClient,
  floodEventListClient,
  floodEventsClient,
  okBody,
  priorityOverrideClient,
} from '@/lib/api';

export type FloodEvents = InferResponseType<typeof floodEventsClient.index.$get, 200>;
export type FloodEvent = FloodEvents['open'][number];

/** The server's failure code, when there was one: without one, nobody knows what became of the request. */
export class FloodError extends Error {
  constructor(
    readonly code: string | undefined,
    /** The open events in the way, when the area overlaps them. */
    readonly overlapping: readonly string[] = [],
    /** The newer Evacuation Status, when the one an update was made on has changed. */
    readonly newerStatus?: EvacuationStatusView,
    /** The answer's details as they came, read through `failureDetails`. */
    readonly details?: unknown,
  ) {
    super(code ?? 'UNKNOWN');
  }
}

function floodError(code: string | undefined, details?: unknown) {
  const overlap = overlapDetailsSchema.safeParse(details);
  const changed = statusChangedDetailsSchema.safeParse(details);
  return new FloodError(
    code,
    overlap.success ? overlap.data.events : [],
    changed.success ? changed.data.current : undefined,
    details,
  );
}

/** The Flood Events as the server lists them, and whether this account may declare one. */
export const floodEventsQueryOptions = queryOptions({
  queryKey: [FLOOD_MODULE.moduleId, 'events'] as const,
  refetchOnWindowFocus: true,
  queryFn: async () => okBody(await floodEventsClient.index.$get(), floodError),
});

export type AreaOptions = InferResponseType<
  (typeof floodEventsClient)['area-options']['$get'],
  200
>;
export type AreaSubdistrict = AreaOptions['subdistricts'][number];

/** The subdistricts and villages an area is chosen from; only an Event Coordinator reads them. */
export const areaOptionsQueryOptions = queryOptions({
  queryKey: [FLOOD_MODULE.moduleId, 'area-options'] as const,
  queryFn: async () => okBody(await floodEventsClient['area-options'].$get(), floodError),
});

export type AreaPreview = InferResponseType<typeof floodEventsClient.preview.$post, 200>;

/** What an area holds, as counts, before it is declared. */
export const previewArea = async (area: FloodArea) =>
  okBody(await floodEventsClient.preview.$post({ json: area }), floodError);

export const declareFloodEvent = async (declaration: DeclareFloodEvent) =>
  okBody(await floodEventsClient.index.$post({ json: declaration }), floodError);

export type FloodEventPage = InferResponseType<(typeof floodEventsClient)[':eventId']['$get'], 200>;
export type EventHistoryEntry = FloodEventPage['history'][number];

/** One event with its history, and what a change is made from for whoever may make one (#33). */
export const eventQueryOptions = (eventId: string) =>
  queryOptions({
    queryKey: [FLOOD_MODULE.moduleId, 'event', eventId] as const,
    queryFn: async () =>
      okBody(await floodEventsClient[':eventId'].$get({ param: { eventId } }), floodError),
  });

export type EventListPage = InferResponseType<
  (typeof floodEventListClient)[':eventId']['people']['$get'],
  200
> & {
  /** What it was read for: while another list is read, this one may stand in for it. */
  asked: EventListQuery;
};
export type ListedPerson = EventListPage['people'][number];
export type StatusCounts = EventListPage['statusCounts'];

export type ResponsibleUnit = ListedPerson['responsibleUnit'];
/** A unit as the list is kept to it, and told apart from the others. */
export const unitKeyOf = (unit: ResponsibleUnit) =>
  unit.kind === 'unit' ? unit.serviceUnitId : unit.kind;

/** Everyone counted, whichever status they are in. */
export const totalOf = (counts: StatusCounts) =>
  EVACUATION_STATUSES.reduce((total, status) => total + counts[status], 0);

/** Every page of one event's list. */
export const eventListKey = (eventId: string) =>
  [FLOOD_MODULE.moduleId, 'event-list', eventId] as const;

/** One page of an event's list, as the registry and Flood hold it when it is read. */
export const eventListQueryOptions = (eventId: string, query: EventListQuery) =>
  queryOptions({
    queryKey: [...eventListKey(eventId), query] as const,
    queryFn: async (): Promise<EventListPage> => ({
      ...(await okBody(
        await floodEventListClient[':eventId'].people.$get({
          param: { eventId },
          query: { ...query, page: String(query.page) },
        }),
        floodError,
      )),
      asked: query,
    }),
  });

export type EnrollmentForm = InferResponseType<
  (typeof floodEnrollmentClient)[':eventId']['enrollment-form']['$get'],
  200
>;
/** The event someone is added to, and what a new Person's form needs to know of it. */
export const enrollmentFormQueryOptions = (eventId: string) =>
  queryOptions({
    queryKey: [FLOOD_MODULE.moduleId, 'enrollment-form', eventId] as const,
    queryFn: async () =>
      okBody(
        await floodEnrollmentClient[':eventId']['enrollment-form'].$get({ param: { eventId } }),
        floodError,
      ),
  });

/** The answer to a saved status: how the person stands now, and whether by this record. */
export type RecordedStatus = InferResponseType<
  (typeof evacuationStatusClient)[':eventId']['evacuation-status']['$post'],
  201
>;

/** A save with no answer after this long is told as one, rather than waited for in a dead spot. */
const SAVE_TIMEOUT_MS = 20_000;

const saveInit = () => ({ init: { signal: AbortSignal.timeout(SAVE_TIMEOUT_MS) } });

/** Adds a Person already in the registry to the event's list, by their handle (#34). */
export const enrolInEmergency = async (eventId: string, person: string) =>
  okBody(
    await floodEnrollmentClient[':eventId']['emergency-enrollments'].$post(
      { param: { eventId }, json: { person } },
      saveInit(),
    ),
    floodError,
  );

/** Registers a Person found during the event and adds them to its list, both or neither. */
export const registerAndEnrol = async (eventId: string, registration: RegisterInEmergency) =>
  okBody(
    await floodEnrollmentClient[':eventId']['found-people'].$post(
      { param: { eventId }, json: registration },
      saveInit(),
    ),
    floodError,
  );

/** Whom the list was last added to, for it to say so once. */
export interface AddedPerson {
  handle: string;
  fullName: string;
}
/** Held in memory only: a name is never kept in the browser's history. */
export const addedPersonKey = (eventId: string) =>
  [FLOOD_MODULE.moduleId, 'added-person', eventId] as const;

export const recordEvacuationStatus = async (eventId: string, update: RecordEvacuationStatus) =>
  okBody(
    await evacuationStatusClient[':eventId']['evacuation-status'].$post(
      { param: { eventId }, json: update },
      saveInit(),
    ),
    floodError,
  );

/** Overrides a Person's priority within this event, with a reason (#31). */
export const overridePriority = async (eventId: string, override: RecordPriorityOverride) =>
  okBody(
    await priorityOverrideClient[':eventId']['priority-override'].$post(
      { param: { eventId }, json: override },
      saveInit(),
    ),
    floodError,
  );

/** Withdraws the override in force, with a reason (#31). */
export const withdrawOverride = async (eventId: string, withdrawal: WithdrawPriorityOverride) =>
  okBody(
    await priorityOverrideClient[':eventId']['priority-override'].withdrawal.$post(
      { param: { eventId }, json: withdrawal },
      saveInit(),
    ),
    floodError,
  );

export type AreaMovement = InferResponseType<
  (typeof floodEventChangesClient)[':eventId']['area']['preview']['$post'],
  200
>;

/** Who would join an open event's list and who would leave it, as counts, were its area this (#33). */
export const previewAdjustment = async (eventId: string, adjustment: AdjustFloodArea) =>
  okBody(
    await floodEventChangesClient[':eventId'].area.preview.$post({
      param: { eventId },
      json: adjustment,
    }),
    floodError,
  );

export const adjustFloodArea = async (eventId: string, adjustment: AdjustFloodArea) =>
  okBody(
    await floodEventChangesClient[':eventId'].area.$post(
      { param: { eventId }, json: adjustment },
      saveInit(),
    ),
    floodError,
  );

/** Corrects an open event's name or start, with a reason (#33). */
export const correctFloodEvent = async (eventId: string, correction: CorrectFloodEvent) =>
  okBody(
    await floodEventChangesClient[':eventId'].correction.$post(
      { param: { eventId }, json: correction },
      saveInit(),
    ),
    floodError,
  );
