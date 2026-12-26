import { z } from 'zod';
import type { ThaiPhcCopy } from './repositories/thaiphc-copy-repository';

/** The three lists Care Map reads of ThaiPHC for a district, each answered as ThaiPHC words it. */
export interface ThaiPhc {
  subdistricts(districtCode: string): Promise<unknown>;
  villages(districtCode: string): Promise<unknown>;
  healthServices(districtCode: string): Promise<unknown>;
}

/**
 * ThaiPHC lists the District Health Office among the units, told apart by this type. It is not a
 * Service Unit (GLOSSARY.md), so it is not copied.
 */
const DISTRICT_HEALTH_OFFICE = 'สำนักงานสาธารณสุขอำเภอ';

const text = z.string().trim().min(1);
/** ThaiPHC leaves out what it does not know, or gives it empty. */
const optionalText = z
  .string()
  .trim()
  .nullish()
  .transform((value) => value || null);

/** A number or its digits. Coercing alone would read an empty one as 0. */
const villageNumber = z.union([z.number(), text.transform(Number)]).pipe(z.number().int());

// An empty list is taken for a fault of ThaiPHC: copying it would empty Care Map's.
const subdistrictsSchema = z.object({
  items: z.array(z.object({ code: text, name_th: text })).min(1),
});

const villagesSchema = z.object({
  items: z
    .array(
      z.object({
        code: text,
        subdistrict_code: text,
        village_no: villageNumber,
        name_th: text,
        health_service_code: optionalText,
      }),
    )
    .min(1),
});

const healthServicesSchema = z.object({
  items: z.array(
    z.object({
      health_service_code: text,
      legacy_5digit_code: optionalText,
      legacy_9digit_code: optionalText,
      health_service_name_th: text,
      health_service_type: z.object({ name_th: text }),
    }),
  ),
});

/**
 * The one place that knows how ThaiPHC words its answers. Throws when it cannot read one, or when
 * one goes beyond the Geographic Scope.
 */
export async function readThaiPhc(thaiPhc: ThaiPhc, districtCode: string): Promise<ThaiPhcCopy> {
  const [subdistricts, villages, healthServices] = await Promise.all([
    thaiPhc.subdistricts(districtCode).then((answer) => subdistrictsSchema.parse(answer).items),
    thaiPhc.villages(districtCode).then((answer) => villagesSchema.parse(answer).items),
    thaiPhc.healthServices(districtCode).then((answer) => healthServicesSchema.parse(answer).items),
  ]);

  const outside = subdistricts.filter(({ code }) => !code.startsWith(districtCode));
  if (outside.length > 0) {
    const codes = outside.map(({ code }) => code).join(', ');
    throw new Error(`ThaiPHC lists subdistricts outside district ${districtCode}: ${codes}`);
  }

  const serviceUnits = healthServices
    .filter((unit) => unit.health_service_type.name_th !== DISTRICT_HEALTH_OFFICE)
    .map((unit) => ({
      code: unit.health_service_code,
      fiveDigitCode: unit.legacy_5digit_code,
      nineDigitCode: unit.legacy_9digit_code,
      name: unit.health_service_name_th,
    }));
  if (serviceUnits.length === 0) {
    throw new Error(`ThaiPHC lists no Service Unit in district ${districtCode}`);
  }
  const unitCodes = new Set(serviceUnits.map(({ code }) => code));
  for (const list of [subdistricts, villages, serviceUnits]) {
    if (new Set(list.map(({ code }) => code)).size < list.length) {
      throw new Error(`ThaiPHC lists one code twice in district ${districtCode}`);
    }
  }

  return {
    subdistricts: subdistricts.map(({ code, name_th }) => ({ code, name: name_th })),
    serviceUnits,
    villages: villages.map(({ health_service_code: unitCode, ...village }) => ({
      code: village.code,
      subdistrictCode: village.subdistrict_code,
      villageNumber: village.village_no,
      name: village.name_th,
      // None as well when it is the District Health Office, or a unit of another district.
      serviceUnitCode: unitCode !== null && unitCodes.has(unitCode) ? unitCode : null,
    })),
  };
}
