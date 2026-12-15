import { z } from 'zod';
import { calendarDateSchema } from './person';

/**
 * A Thai contact number as digits only (#1 story 109): a landline of nine digits
 * or a mobile of ten, from 0. Spaces and dashes typed with it are dropped.
 */
export const contactNumberSchema = z
  .string()
  .max(20)
  .transform((value) => value.replace(/[\s-]/g, ''))
  .pipe(z.string().regex(/^0\d{8,9}$/, 'Not a Thai contact number'));

/**
 * Adding a contact number: the Person's own, or a member of their Care Network's,
 * by that member's session-bound handle.
 */
export const addContactNumberSchema = z
  .object({
    owner: z.discriminatedUnion('kind', [
      z.object({ kind: z.literal('person') }).strict(),
      z.object({ kind: z.literal('member'), handle: z.string().min(1).max(512) }).strict(),
    ]),
    number: contactNumberSchema,
    /** The day it came into use: today when left out (#1 story 111). */
    effectiveDate: calendarDateSchema.optional(),
  })
  .strict();
export type AddContactNumber = z.input<typeof addContactNumberSchema>;

/** Ending a contact number: no longer in use from the day stated, today when left out. */
export const endContactNumberSchema = z
  .object({ effectiveDate: calendarDateSchema.optional() })
  .strict();
export type EndContactNumber = z.infer<typeof endContactNumberSchema>;
