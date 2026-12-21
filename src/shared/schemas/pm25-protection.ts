import { z } from 'zod';
import type { RecordedStamp } from './recorded-stamp';

/** The most of anything one Protection Action counts, in its type's unit. */
export const MAX_PROTECTION_QUANTITY = 1_000_000;

/**
 * Recording a Protection Action within an open PM2.5 Episode (Spec #3 stories 63–68): what was
 * done, where and how much, in its type's unit. It names no Person and has no field for one
 * (story 67, BEH-043).
 */
export const recordProtectionActionSchema = z.strictObject({
  /** Made by the client, so that saving the same Protection Action twice records it once. */
  action: z.uuid(),
  subdistrictCode: z.string().regex(/^\d{6}$/),
  /** A type of the declared list. */
  type: z.string().min(1).max(50),
  quantity: z.number().int().min(1).max(MAX_PROTECTION_QUANTITY),
  /** When it was done, if not now: earlier is fine, later is refused by the server's clock. */
  effectiveAt: z.iso.datetime({ offset: true }).optional(),
});
export type RecordProtectionAction = z.infer<typeof recordProtectionActionSchema>;

/** A type of the declared list, with the unit it is counted in. */
export interface ProtectionActionType {
  code: string;
  label: string;
  unit: string;
}

/** A subdistrict by its code, and its name now where master data holds one. */
export interface ProtectionSubdistrict {
  code: string;
  name: string | null;
}

/** A subdistrict a Protection Action may be recorded for: any of the Geographic Scope (story 63). */
export interface ProtectionSubdistrictChoice extends ProtectionSubdistrict {
  /** Whether it is in the episode's area, so that a form can offer those first. */
  inArea: boolean;
}

/** How much of one type was done in one subdistrict, in that type's unit. */
interface ProtectionQuantity {
  subdistrict: ProtectionSubdistrict;
  type: string;
  label: string;
  quantity: number;
  unit: string;
}

/** One Protection Action as staff read it. */
export interface ProtectionActionView extends ProtectionQuantity {
  recorded: RecordedStamp;
}

/**
 * How much of one type was done in one subdistrict by one recorder, in that type's unit. Types
 * are never added together, and nothing here counts people (story 70, BEH-044).
 */
export interface ProtectionTotal extends ProtectionQuantity {
  organization: RecordedStamp['organization'];
}
