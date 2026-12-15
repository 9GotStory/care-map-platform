import { z } from 'zod';
import { calendarDateSchema } from './person';

/**
 * The declared Medical Device Dependency list (#1 story 108). Provisional until
 * the Product Owner supplies it (Spec #1, Further Notes; Product Owner,
 * 2026-12-15): stored by these stable codes, so the wording can change without
 * touching recorded facts.
 */
export const MEDICAL_DEVICES = [
  'oxygen_concentrator',
  'oxygen_cylinder',
  'home_ventilator',
  'suction_machine',
  'air_mattress',
  'feeding_tube',
  'tracheostomy',
  'peritoneal_dialysis',
  'other',
] as const;
export type MedicalDevice = (typeof MEDICAL_DEVICES)[number];

/** Adding a Medical Device Dependency: a device from the declared list, from when (story 111). */
export const addDeviceSchema = z
  .object({ device: z.enum(MEDICAL_DEVICES), effectiveDate: calendarDateSchema.optional() })
  .strict();
export type AddDevice = z.infer<typeof addDeviceSchema>;
