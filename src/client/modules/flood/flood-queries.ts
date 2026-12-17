import { FLOOD_MODULE } from '@shared/modules/flood';
import {
  EVACUATION_STATUSES,
  statusChangedDetailsSchema,
  type EvacuationStatusView,
  type RecordEvacuationStatus,
} from '@shared/schemas/evacuation-status';
import {
  eventListQuerySchema,
  overlapDetailsSchema,
  type DeclareFloodEvent,
  type EventListQuery,
  type FloodArea,
} from '@shared/schemas/flood-event';
import { queryOptions } from '@tanstack/react-query';
import type { InferResponseType } from 'hono/client';
import { useSearchParams } from 'react-router';
import { evacuationStatusClient, floodEventListClient, floodEventsClient, okBody } from '@/lib/api';
import { askedIn, choosing } from '@/lib/list-address';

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

export type EventListPage = InferResponseType<
  (typeof floodEventListClient)[':eventId']['people']['$get'],
  200
>;
export type ListedPerson = EventListPage['people'][number];
export type StatusCounts = EventListPage['statusCounts'];

type ResponsibleUnit = ListedPerson['responsibleUnit'];
/** A unit as the list is kept to it, and told apart from the others. */
export const unitKeyOf = (unit: ResponsibleUnit) =>
  unit.kind === 'unit' ? unit.serviceUnitId : unit.kind;
export const unitName = (unit: ResponsibleUnit) =>
  unit.kind === 'unit' ? unit.name : 'ไม่มีหน่วยรับผิดชอบ';

export const villageName = ({ villageNumber, name }: { villageNumber: number; name: string }) =>
  `ม.${villageNumber} ${name}`;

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
    queryFn: async () =>
      okBody(
        await floodEventListClient[':eventId'].people.$get({
          param: { eventId },
          query: { ...query, page: String(query.page) },
        }),
        floodError,
      ),
  });

/** What an event's list may be kept to, besides its page. */
const FILTERS = ['unit', 'village', 'status', 'device'] as const;
/** What is chosen of them; an empty one is let go. */
export type EventListChoice = Partial<Record<(typeof FILTERS)[number], string>>;

export const isFiltered = (query: EventListQuery) =>
  FILTERS.some((filter) => query[filter] !== undefined);

/**
 * What the address asks of the list, so that back, reload and coming back from a person
 * return to it.
 */
export function useEventListAddress() {
  const [search, setSearch] = useSearchParams();
  const choose = (choice: EventListChoice) =>
    setSearch(choosing(search, choice), { replace: true });
  return {
    query: eventListQuerySchema.parse(askedIn(search, eventListQuerySchema.shape)),
    /** Keeps the list to this besides what it is kept to already, from the first page. */
    choose,
    /** The list kept to this and nothing else. */
    only: (choice: EventListChoice) => ({
      search: choosing(new URLSearchParams(), choice).toString(),
    }),
    clear: () => choose(Object.fromEntries(FILTERS.map((filter) => [filter, '']))),
  };
}

/** The answer to a saved status: how the person stands now, and whether by this record. */
export type RecordedStatus = InferResponseType<
  (typeof evacuationStatusClient)[':eventId']['evacuation-status']['$post'],
  201
>;

/** A save with no answer after this long is told as one, rather than waited for in a dead spot. */
const SAVE_TIMEOUT_MS = 20_000;

export const recordEvacuationStatus = async (eventId: string, update: RecordEvacuationStatus) =>
  okBody(
    await evacuationStatusClient[':eventId']['evacuation-status'].$post(
      { param: { eventId }, json: update },
      { init: { signal: AbortSignal.timeout(SAVE_TIMEOUT_MS) } },
    ),
    floodError,
  );
