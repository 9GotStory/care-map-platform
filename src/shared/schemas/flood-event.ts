import { z } from 'zod';
import { subdistrictCodeSchema, villageCodeSchema } from './master-data';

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

/** Declaring a Flood Event (Spec #2 stories 1 and 5). */
export const declareFloodEventSchema = z
  .object({
    name: z.string().trim().min(1).max(MAX_EVENT_NAME_LENGTH),
    /** When the flood began: earlier than now is fine, later is refused by the server's clock. */
    startedAt: z.iso.datetime({ offset: true }),
    area: floodAreaSchema,
  })
  .strict();
export type DeclareFloodEvent = z.infer<typeof declareFloodEventSchema>;

/** What a refusal for an overlapping area carries: the names of the open events in the way. */
export const overlapDetailsSchema = z.object({ events: z.array(z.string()).min(1) });
export type OverlapDetails = z.infer<typeof overlapDetailsSchema>;
