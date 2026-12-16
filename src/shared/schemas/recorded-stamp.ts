import { z } from 'zod';

/** When a fact took effect, when it was entered, and by whom: the person, and the unit the stamp shows. */
export const recordedStampSchema = z.object({
  effectiveAt: z.string(),
  enteredAt: z.string(),
  by: z.string().nullable(),
  organization: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('unit'), name: z.string().nullable() }),
    z.object({ kind: z.literal('district_health_office') }),
  ]),
});
export type RecordedStamp = z.infer<typeof recordedStampSchema>;
