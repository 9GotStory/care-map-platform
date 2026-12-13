import { z } from 'zod';

/** A name as master data keeps it: Thai text a person types, trimmed. */
const nameSchema = z.string().trim().min(1).max(100);

/** A subdistrict's six-digit administrative code. */
export const subdistrictCodeSchema = z.string().regex(/^\d{6}$/);

/** Adding a subdistrict of the Geographic Scope. */
export const addSubdistrictSchema = z
  .object({ code: subdistrictCodeSchema, name: nameSchema })
  .strict();
export type AddSubdistrict = z.infer<typeof addSubdistrictSchema>;

/** Correcting the name a piece of master data is shown under; its code never changes. */
export const renameSchema = z.object({ name: nameSchema }).strict();
export type Rename = z.infer<typeof renameSchema>;

/** A village's eight-digit code: its subdistrict's code and its two-digit number. */
export const villageCodeSchema = z.string().regex(/^\d{8}$/);

/** Adding a village (หมู่บ้าน) to a subdistrict, by its number (หมู่ที่) there. */
export const addVillageSchema = z
  .object({
    subdistrictCode: subdistrictCodeSchema,
    villageNumber: z.number().int().min(1).max(99),
    name: nameSchema,
  })
  .strict();
export type AddVillage = z.infer<typeof addVillageSchema>;

/** The code a village is known by: its subdistrict's code and its number, two digits. */
export function villageCode(village: Pick<AddVillage, 'subdistrictCode' | 'villageNumber'>) {
  return `${village.subdistrictCode}${String(village.villageNumber).padStart(2, '0')}`;
}

/** The kinds of Service Unit (GLOSSARY): รพ., รพ.สต. and สสช. */
export const SERVICE_UNIT_KINDS = [
  'hospital',
  'health_promoting_hospital',
  'community_health_station',
] as const;
export type ServiceUnitKind = (typeof SERVICE_UNIT_KINDS)[number];

/** The permanent ID a Service Unit is known by, also named by a Service Unit Staff role. */
export const serviceUnitIdSchema = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9-]{0,49}$/);

/** A Service Unit's name and kind, as added or corrected. */
const serviceUnitDetailsSchema = z.object({
  name: nameSchema,
  kind: z.enum(SERVICE_UNIT_KINDS),
});

/** Adding a Service Unit to master data. */
export const addServiceUnitSchema = serviceUnitDetailsSchema
  .extend({ serviceUnitId: serviceUnitIdSchema })
  .strict();
export type AddServiceUnit = z.infer<typeof addServiceUnitSchema>;

/** Correcting a Service Unit's name or kind; its ID never changes. */
export const correctServiceUnitSchema = serviceUnitDetailsSchema.strict();
export type CorrectServiceUnit = z.infer<typeof correctServiceUnitSchema>;

/** The most villages one Service Area may list. */
export const MAX_SERVICE_AREA_VILLAGES = 500;

/** Setting the villages a Service Unit covers; an empty list is allowed. */
export const setServiceAreaSchema = z
  .object({
    villageCodes: z
      .array(villageCodeSchema)
      .max(MAX_SERVICE_AREA_VILLAGES)
      .refine((codes) => new Set(codes).size === codes.length, 'A village is listed twice'),
  })
  .strict();
export type SetServiceArea = z.infer<typeof setServiceAreaSchema>;
