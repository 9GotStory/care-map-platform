import { z } from 'zod';
import { ADL_MAX_SCORE, type DependencyLevel } from '../modules/adl-criteria';
import {
  serviceUnitIdSchema,
  subdistrictCodeSchema,
  unitFilterSchema,
  villageCodeSchema,
} from './master-data';
import { REASON_MAX_LENGTH } from './work-queues';

/**
 * Declared lists for registration, confirmed by the Product Owner (#104): stored by
 * these stable codes, so the wording can change without touching recorded facts. A
 * code is never reused, and a retired one stays readable for facts already recorded.
 */
export const SEXES = ['male', 'female', 'unknown'] as const;
export type Sex = (typeof SEXES)[number];

/** The general Name Titles (GLOSSARY): no rank. It says nothing about sex, nor sex about it. */
export const NAME_TITLES = ['nai', 'nang', 'nangsao', 'dekchai', 'dekying'] as const;
export type NameTitle = (typeof NAME_TITLES)[number];

/** Why the Thai national ID has no number yet. The number itself arrives with #13. */
export const NO_NATIONAL_ID_REASONS = [
  'no_card',
  'not_yet_known',
  'not_thai_national',
  // Interim until the number itself can be entered (#13): it exists and is known.
  'number_pending_entry',
] as const;
export type NoNationalIdReason = (typeof NO_NATIONAL_ID_REASONS)[number];

/** Where a Person stands in the registry (GLOSSARY: Registration Status). */
export const REGISTRATION_STATUSES = [
  'active',
  'inactive',
  'moved_out',
  'registered_in_error',
] as const;
export type RegistrationStatus = (typeof REGISTRATION_STATUSES)[number];

/** Whether a Person is alive, kept apart from Registration Status (GLOSSARY: Vital Status). */
export const VITAL_STATUSES = ['alive', 'deceased', 'unknown'] as const;
export type VitalStatus = (typeof VITAL_STATUSES)[number];

/** How a Dwelling's location is known (brief: verified, unverified, or none). */
export const LOCATION_STATES = ['none', 'unverified', 'verified'] as const;
export type LocationState = (typeof LOCATION_STATES)[number];

/**
 * The coarsest fix recorded as verified, in metres (Product Owner, 2026-12-14):
 * provisional until a health officer sets it. A coarser fix is not taken.
 */
export const MAX_VERIFIED_ACCURACY_METERS = 100;

const latitude = z.number().min(-90).max(90);
const longitude = z.number().min(-180).max(180);

/**
 * A Dwelling's location and how far to trust it (#1 story 83): taken from the
 * device at the house (verified, with the accuracy the device reported), a pin
 * placed on a map (unverified), or none. It goes only to Care Map's server (ADR-0031).
 */
export const dwellingLocationSchema = z.discriminatedUnion('state', [
  z
    .object({
      state: z.literal('verified'),
      latitude,
      longitude,
      accuracyMeters: z.number().positive().max(MAX_VERIFIED_ACCURACY_METERS),
    })
    .strict(),
  z.object({ state: z.literal('unverified'), latitude, longitude }).strict(),
  z.object({ state: z.literal('none') }).strict(),
]);
export type DwellingLocation = z.infer<typeof dwellingLocationSchema>;

/** A location the device reported at the house: the verified kind, before it is stated as one. */
export type DeviceFix = Omit<Extract<DwellingLocation, { state: 'verified' }>, 'state'>;

/** Where a location puts the Dwelling, or nothing when it has none (left out, or stated as none). */
export function positionOf(
  location: DwellingLocation | undefined,
): { latitude: number; longitude: number } | undefined {
  return location === undefined || location.state === 'none' ? undefined : location;
}

/** A new Dwelling: its structured address, and its location if one was taken (brief decision 4). */
export const newDwellingSchema = z
  .object({
    houseNumber: z.string().trim().min(1).max(30),
    villageCode: villageCodeSchema,
    /** Left out, there is no location yet: it may come later. */
    location: dwellingLocationSchema.optional(),
  })
  .strict();
export type NewDwelling = z.infer<typeof newDwellingSchema>;

/**
 * Where a Person lives (#1 story 81): a new Dwelling, or one someone in scope
 * already lives at, chosen by its session-bound handle. One house is one place.
 */
export const dwellingChoiceSchema = z.union([
  newDwellingSchema,
  z.object({ handle: z.string().min(1).max(512) }).strict(),
]);
export type DwellingChoice = z.infer<typeof dwellingChoiceSchema>;

/**
 * A Dwelling Correction (#1 story 105): the address as it should have been
 * recorded, and the residents it was confirmed for, as the opaque `residentsSeen`
 * the Dwelling was read with, so nobody is moved by surprise. A location left out
 * stays as it was; stated, it replaces it, and `none` removes a wrong one. Started
 * from a Data Quality Review item, it resolves that item too, with the reason (#55).
 */
export const dwellingCorrectionSchema = newDwellingSchema
  .extend({
    residentsSeen: z.string().min(1).max(100),
    resolves: z
      .object({
        item: z.string().min(1).max(512),
        /** The address version the item's view showed, so that nothing changed since is overwritten. */
        version: z.number().int().min(1),
        reason: z.string().max(REASON_MAX_LENGTH),
      })
      .strict()
      .optional(),
  })
  .strict();
export type DwellingCorrection = z.infer<typeof dwellingCorrectionSchema>;

/** Who stated a Recorded Age, in the order the form offers them. */
export const RECORDED_AGE_SOURCES = [
  'the_person',
  'a_relative',
  'a_caregiver',
  'a_health_volunteer',
  'a_document',
] as const;
export type RecordedAgeSource = (typeof RECORDED_AGE_SOURCES)[number];

/** A calendar date as YYYY-MM-DD (Gregorian), and a real one. */
export const calendarDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => {
    const date = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
  }, 'Not a calendar date');

/**
 * A Relocation (#1 stories 103, 104): the Dwelling the Person now lives at, and the day
 * they moved, the calendar date of its Effective Time. It never performs a Transfer.
 */
export const relocationSchema = z
  .object({ dwelling: dwellingChoiceSchema, effectiveDate: calendarDateSchema })
  .strict();
export type Relocation = z.infer<typeof relocationSchema>;

/** A year of birth, in the Common Era. */
const birthYearSchema = z.number().int().min(1880).max(2200);

/** A Date of Birth: a full date, a year only, or unknown. Never invented (ADR-0006). */
export const dateOfBirthSchema = z.discriminatedUnion('precision', [
  z.object({ precision: z.literal('date'), date: calendarDateSchema }).strict(),
  z.object({ precision: z.literal('year'), year: birthYearSchema }).strict(),
  z.object({ precision: z.literal('unknown') }).strict(),
]);
export type DateOfBirth = z.infer<typeof dateOfBirthSchema>;

/** An age as someone stated it, with the date it was true and who stated it. */
export const recordedAgeSchema = z
  .object({
    years: z.number().int().min(0).max(130),
    asOf: calendarDateSchema,
    source: z.enum(RECORDED_AGE_SOURCES),
  })
  .strict();

/** The Primary Responsible Unit, or Unassigned (ADR-0007). */
export const responsibleUnitSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('unit'), serviceUnitId: serviceUnitIdSchema }).strict(),
  z.object({ kind: z.literal('unassigned') }).strict(),
]);
export type ResponsibleUnit = z.infer<typeof responsibleUnitSchema>;

/** The longest a given or a family name may be. */
export const NAME_PART_MAX_LENGTH = 100;

/** A given or a family name, with no space around it and one between its words. */
const namePartSchema = z
  .string()
  .transform((part) => part.trim().replace(/\s+/g, ' '))
  .pipe(z.string().min(1).max(NAME_PART_MAX_LENGTH));

/**
 * The minimum a Person is registered with (#1 story 75, brief decision 4). Service
 * Unit Staff leave the unit out: theirs is the Primary Responsible Unit. District
 * Health Office Staff choose a unit or Unassigned.
 */
export const registerPersonSchema = z
  .object({
    /** Only the given name is asked for: a part left out is not known, and never invented. */
    nameTitle: z.enum(NAME_TITLES).optional(),
    givenName: namePartSchema,
    familyName: namePartSchema.optional(),
    sex: z.enum(SEXES),
    dateOfBirth: dateOfBirthSchema,
    recordedAge: recordedAgeSchema.optional(),
    dwelling: dwellingChoiceSchema,
    nationalId: z
      .object({ answer: z.literal('reason'), reason: z.enum(NO_NATIONAL_ID_REASONS) })
      .strict(),
    adl: z
      .object({
        totalScore: z.number().int().min(0).max(ADL_MAX_SCORE),
        carriedOutOn: calendarDateSchema,
      })
      .strict(),
    responsibleUnit: responsibleUnitSchema.optional(),
    /**
     * Register despite the possible duplicates shown (#14): the opaque `seen` they were
     * answered with, so that one found since is shown too before anything is saved.
     */
    registerAnyway: z
      .object({ seen: z.string().min(1).max(100) })
      .strict()
      .optional(),
  })
  .strict();
export type RegisterPerson = z.infer<typeof registerPersonSchema>;

/**
 * The same minimum for a Person found during a Module's event (#114; #1 story 91): the event
 * stands as the reason for being in the registry, so an ADL Assessment may wait.
 */
export const registerInEmergencySchema = registerPersonSchema.partial({ adl: true });
export type RegisterInEmergency = z.infer<typeof registerInEmergencySchema>;

/** The Dwellings of one village, to choose from (#17): a list filter, so it may sit in the query string. */
export const dwellingsQuerySchema = z.object({ village: villageCodeSchema }).strict();

/** How many Persons a search shows; more than that asks for a narrower search. */
export const PEOPLE_SEARCH_SIZE = 20;

/** A Person Name, or part of one, as it is looked for. */
const nameLookedForSchema = z.string().trim().min(1).max(200);

/**
 * Looking for a Person before registering one (#14; #1 story 71): by name, birth year or
 * village, at least one. It travels in the body, so that no name is ever in an address.
 */
export const peopleSearchSchema = z
  .object({
    name: nameLookedForSchema.optional(),
    birthYear: birthYearSchema.optional(),
    village: villageCodeSchema.optional(),
  })
  .strict()
  .refine((query) => Object.values(query).some((value) => value !== undefined), {
    message: 'Nothing to look for',
  });
export type PeopleSearch = z.infer<typeof peopleSearchSchema>;

/**
 * What the people list may be kept to by Dependency Level: each level, and the two ways of
 * having none, told apart (GLOSSARY: Not Assessed, Assessment Unknown).
 */
export const LEVEL_FILTERS = [
  'bed_bound',
  'home_bound',
  'socially_active',
  'not_assessed',
  'unknown',
] as const satisfies readonly (DependencyLevel | 'not_assessed' | 'unknown')[];
export type LevelFilter = (typeof LEVEL_FILTERS)[number];

/** What the people list goes by, and which way. Whoever it is not known of stands last either way. */
export const PEOPLE_SORTS = ['name', 'age', 'village', 'level'] as const;
export type PeopleSort = (typeof PEOPLE_SORTS)[number];
export const SORT_ORDERS = ['asc', 'desc'] as const;
export type SortOrder = (typeof SORT_ORDERS)[number];

/**
 * Which of the people list to read (#19; #1 stories 65 and 66). It may stand in an address, so
 * it holds no name or identifier; pages are numbered from 1.
 */
export const peopleListQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).max(10_000).default(1),
    /** The people of this unit only, or those with none. A unit only ever sees its own. */
    unit: unitFilterSchema.optional(),
    subdistrict: subdistrictCodeSchema.optional(),
    village: villageCodeSchema.optional(),
    level: z.enum(LEVEL_FILTERS).optional(),
    /** Those recorded as relying on a medical device. Not recorded is told apart, never taken for none. */
    device: z.literal('dependent').optional(),
    /** Those with No Caregiver, an established fact. Caregiver Not Recorded is told apart. */
    caregiver: z.literal('none').optional(),
    incomplete: z.literal('yes').optional(),
    review: z.literal('due').optional(),
    sort: z.enum(PEOPLE_SORTS).default('name'),
    order: z.enum(SORT_ORDERS).default('asc'),
  })
  .strict();
export type PeopleListQuery = z.infer<typeof peopleListQuerySchema>;

/** The name the people list is kept to as well: it travels in the body, never in an address. */
export const peopleListNameSchema = z.object({ name: nameLookedForSchema }).strict();

/** The sections a person page can ask to complete (Spec #1, Completeness), in its order. */
export const PERSON_SECTIONS = [
  'date_of_birth',
  'national_id',
  'dwelling_location',
  'caregiver',
  'adl',
  'medical_device_dependency',
  'responsible_unit',
] as const;
export type PersonSection = (typeof PERSON_SECTIONS)[number];

/**
 * The registry sections of the person page (information architecture §5), in its
 * order. The page dates each by the last record made in it (story 93). A Periodic
 * Review, which confirms a section without changing it, arrives with #23.
 */
export const REGISTRY_SECTIONS = [
  'identity',
  'residence',
  'care_network',
  'health',
  'memberships',
  'responsible_units',
] as const;
export type RegistrySection = (typeof REGISTRY_SECTIONS)[number];

/** What a registry section is made of: what the page asks to complete, and the rest. */
export type SectionPart =
  PersonSection | 'name' | 'sex' | 'contact_numbers' | 'address' | 'memberships';

/** Whether one part is recorded, asked and not known, or not recorded (#1 story 93). */
export type PartState = 'recorded' | 'unknown' | 'not_recorded';

const holdingUnitSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('unit'), serviceUnitId: z.string(), name: z.string() }),
  z.object({ kind: z.literal('unassigned') }),
]);

/** A registered Person as a search or Duplicate Detection shows them. */
const foundPersonSchema = z.object({
  handle: z.string(),
  fullName: z.string(),
  age: z
    .discriminatedUnion('basis', [
      z.object({ basis: z.enum(['date', 'year']), years: z.number() }),
      z.object({ basis: z.literal('recorded'), years: z.number(), asOf: z.string() }),
    ])
    .nullable(),
  houseNumber: z.string().nullable(),
  village: z.object({ code: z.string(), villageNumber: z.number(), name: z.string() }).nullable(),
  responsibleUnit: holdingUnitSchema,
  registrationStatus: z.enum(REGISTRATION_STATUSES),
  vitalStatus: z.enum(VITAL_STATUSES),
});

/**
 * What a registration that meets possible duplicates is refused with (#14): those in scope,
 * the units that hold any others, and the opaque `seen` to register anyway with.
 */
export const possibleDuplicatesSchema = z.object({
  people: z.array(foundPersonSchema),
  elsewhere: z.array(holdingUnitSchema),
  seen: z.string(),
});
export type PossibleDuplicates = z.infer<typeof possibleDuplicatesSchema>;
