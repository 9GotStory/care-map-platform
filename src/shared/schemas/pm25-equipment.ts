import { z } from 'zod';
import { calendarDateSchema } from './person';

/**
 * Recording that equipment was issued to the Dwelling of a Person under Individual Monitoring
 * (Spec #3 story 71): one item, on the day stated or today.
 */
export const issueEquipmentSchema = z.strictObject({
  /** Made by the client, so that saving the same item twice records it once. */
  record: z.uuid(),
  /** A kind of the declared list. */
  kind: z.string().min(1).max(50),
  /** The Dwelling the page showed, so that a page left open never issues to another. */
  dwelling: z.string().min(1).max(512),
  effectiveDate: calendarDateSchema.optional(),
});
export type IssueEquipment = z.infer<typeof issueEquipmentSchema>;

/** Recording that an item came back, named by the handle the page gave (Spec #3 story 71). */
export const returnEquipmentSchema = z.strictObject({
  equipment: z.string().min(1).max(512),
  effectiveDate: calendarDateSchema.optional(),
});
export type ReturnEquipment = z.infer<typeof returnEquipmentSchema>;

/** A kind of the declared list. */
export interface EquipmentKind {
  code: string;
  label: string;
}
