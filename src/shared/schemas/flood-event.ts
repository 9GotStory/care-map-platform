import { z } from 'zod';
import { EVACUATION_STATUSES } from './evacuation-status';
import { subdistrictCodeSchema, unitFilterSchema, villageCodeSchema } from './master-data';

/** The most places of one kind an area may name: more than any one district has. */
const MAX_AREA_PLACES = 500;

/** The area of a Flood Event as chosen: whole subdistricts, single villages, or both. */
export const floodAreaSchema = z
  .object({
    subdistrictCodes: z.array(subdistrictCodeSchema).max(MAX_AREA_PLACES),
    villageCodes: z.array(villageCodeSchema).max(MAX_AREA_PLACES),
  })
  .strict()
  .refine(
    (area) => area.subdistrictCodes.length + area.villageCodes.length > 0,
    'An area names at least one place',
  );
export type FloodArea = z.infer<typeof floodAreaSchema>;

export const MAX_EVENT_NAME_LENGTH = 100;

const eventNameSchema = z.string().trim().min(1).max(MAX_EVENT_NAME_LENGTH);
/** When the flood began: earlier than now is fine, later is refused by the server's clock. */
const startedAtSchema = z.iso.datetime({ offset: true });

/** Declaring a Flood Event (Spec #2 stories 1 and 5). */
export const declareFloodEventSchema = z
  .object({
    name: eventNameSchema,
    startedAt: startedAtSchema,
    area: floodAreaSchema,
  })
  .strict();
export type DeclareFloodEvent = z.infer<typeof declareFloodEventSchema>;

/**
 * Adjusting an open Flood Event's area (Spec #2 story 8): the whole area as it is to be, and the
 * version of the area it was decided on, so that no change overwrites one unseen.
 */
export const adjustFloodAreaSchema = z
  .object({ area: floodAreaSchema, version: z.int().min(1) })
  .strict();
export type AdjustFloodArea = z.infer<typeof adjustFloodAreaSchema>;

export const MAX_CORRECTION_REASON_LENGTH = 500;

/**
 * Correcting an open Flood Event's name or start time (Spec #2 story 10): both as they are to be,
 * why, and how many corrections there were when it was decided.
 */
export const correctFloodEventSchema = z
  .object({
    name: eventNameSchema,
    startedAt: startedAtSchema,
    reason: z.string().trim().min(1).max(MAX_CORRECTION_REASON_LENGTH),
    version: z.int().min(0),
  })
  .strict();
export type CorrectFloodEvent = z.infer<typeof correctFloodEventSchema>;

/** What a refusal of a start later than a recorded status carries: from when the earliest is, never whose. */
export const startAfterStatusDetailsSchema = z.object({ earliestStatusAt: z.iso.datetime() });
export type StartAfterStatusDetails = z.infer<typeof startAfterStatusDetailsSchema>;

/** What a refusal for an overlapping area carries: the names of the open events in the way. */
export const overlapDetailsSchema = z.object({ events: z.array(z.string()).min(1) });
export type OverlapDetails = z.infer<typeof overlapDetailsSchema>;

/** What the list can be sorted by: its order (by Evacuation Priority, when there are criteria), the name, or the status. */
export const EVENT_LIST_SORTS = ['order', 'name', 'status'] as const;
export type EventListSort = (typeof EVENT_LIST_SORTS)[number];

/** Which of an event's list to read (Spec #2 story 26). */
export const eventListQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).max(10_000).default(1),
    /** The people of this unit only, or those with none. A unit only ever sees its own. */
    unit: unitFilterSchema.optional(),
    /** Where the overview's figures by village lead. */
    village: villageCodeSchema.optional(),
    status: z.enum(EVACUATION_STATUSES).optional(),
    /** Those recorded as relying on a medical device. Not recorded is told apart, never taken for none. */
    device: z.literal('dependent').optional(),
    /** By another column than the order, which is the default; each Person keeps their order number (story 29). */
    sort: z.enum(EVENT_LIST_SORTS).optional(),
  })
  .strict();
export type EventListQuery = z.infer<typeof eventListQuerySchema>;
