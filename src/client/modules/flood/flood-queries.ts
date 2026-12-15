import { FLOOD_MODULE } from '@shared/modules/flood';
import {
  overlapDetailsSchema,
  type DeclareFloodEvent,
  type FloodArea,
} from '@shared/schemas/flood-event';
import { queryOptions } from '@tanstack/react-query';
import type { InferResponseType } from 'hono/client';
import { floodEventListClient, floodEventsClient, okBody } from '@/lib/api';

export type FloodEvents = InferResponseType<typeof floodEventsClient.index.$get, 200>;
export type FloodEvent = FloodEvents['open'][number];

/** The server's failure code, when there was one: without one, nobody knows what became of the request. */
export class FloodError extends Error {
  constructor(
    readonly code: string | undefined,
    /** The open events in the way, when the area overlaps them. */
    readonly overlapping: readonly string[] = [],
  ) {
    super(code ?? 'UNKNOWN');
  }
}

function floodError(code: string | undefined, details?: unknown) {
  const overlap = overlapDetailsSchema.safeParse(details);
  return new FloodError(code, overlap.success ? overlap.data.events : []);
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

/** Every page of one event's list. */
export const eventListKey = (eventId: string) =>
  [FLOOD_MODULE.moduleId, 'event-list', eventId] as const;

/** One page of an event's list, as the registry and Flood hold it when it is read. */
export const eventListQueryOptions = (eventId: string, page: number) =>
  queryOptions({
    queryKey: [...eventListKey(eventId), page] as const,
    queryFn: async () =>
      okBody(
        await floodEventListClient[':eventId'].people.$get({
          param: { eventId },
          query: { page: String(page) },
        }),
        floodError,
      ),
  });
