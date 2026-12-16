import { z } from 'zod';

/** The five Evacuation Statuses (GLOSSARY), not yet contacted first (DESIGN.md, Unknown Is Counted). */
export const EVACUATION_STATUSES = [
  'not_contacted',
  'awaiting',
  'evacuated',
  'staying_in_place',
  'unreachable',
] as const;
export type EvacuationStatus = (typeof EVACUATION_STATUSES)[number];

/** Why a Person stays where they are (Spec #2 story 41). */
export const STAYING_REASONS = ['refused_to_move', 'judged_safe'] as const;
export type StayingReason = (typeof STAYING_REASONS)[number];

export const MAX_STATUS_NOTE_LENGTH = 200;
const noteSchema = z.string().trim().min(1).max(MAX_STATUS_NOTE_LENGTH);

/** What every update carries, whichever status it records. */
const UPDATE = {
  /** The Person, by the handle the event's list gave. */
  person: z.string().min(1).max(512),
  /** How many records of the Person in this event whoever records has seen: none is 0. */
  seenVersion: z.int().min(0),
  /** When it happened, if not now: earlier is fine, later is refused by the server's clock. */
  effectiveAt: z.iso.datetime({ offset: true }).optional(),
};

/** Recording how far one Person's evacuation has come within a Flood Event (Spec #2 stories 39–52). */
export const recordEvacuationStatusSchema = z.discriminatedUnion('status', [
  z.strictObject({ ...UPDATE, status: z.literal('not_contacted') }),
  z.strictObject({ ...UPDATE, status: z.literal('awaiting') }),
  z.strictObject({
    ...UPDATE,
    status: z.literal('evacuated'),
    destination: z.discriminatedUnion('kind', [
      z.strictObject({ kind: z.literal('location'), locationId: z.string().min(1).max(100) }),
      // Somewhere not on the list: the note never makes an Evacuation Location (GLOSSARY).
      z.strictObject({ kind: z.literal('elsewhere'), note: noteSchema }),
    ]),
  }),
  z.strictObject({
    ...UPDATE,
    status: z.literal('staying_in_place'),
    reason: z.enum(STAYING_REASONS),
  }),
  z.strictObject({ ...UPDATE, status: z.literal('unreachable'), note: noteSchema.optional() }),
]);
export type RecordEvacuationStatus = z.infer<typeof recordEvacuationStatusSchema>;

/** When a status took effect, when it was entered, and by whom: the person, and the unit the stamp shows. */
const recordedStampSchema = z.object({
  effectiveAt: z.string(),
  enteredAt: z.string(),
  by: z.string().nullable(),
  organization: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('unit'), name: z.string().nullable() }),
    z.object({ kind: z.literal('district_health_office') }),
  ]),
});
export type RecordedStamp = z.infer<typeof recordedStampSchema>;

const VIEWED = { version: z.int().min(1), recorded: recordedStampSchema };

/**
 * How a Person stands in the event. version is how many records of them there are, for an
 * update to say what it has seen; with none at all they are not yet contacted.
 */
export const evacuationStatusViewSchema = z.union([
  z.object({ status: z.literal('not_contacted'), version: z.literal(0), recorded: z.null() }),
  z.discriminatedUnion('status', [
    z.object({ status: z.literal('not_contacted'), ...VIEWED }),
    z.object({ status: z.literal('awaiting'), ...VIEWED }),
    z.object({
      status: z.literal('evacuated'),
      destination: z.discriminatedUnion('kind', [
        z.object({ kind: z.literal('location'), name: z.string().nullable() }),
        z.object({ kind: z.literal('elsewhere'), note: z.string().nullable() }),
      ]),
      ...VIEWED,
    }),
    z.object({
      status: z.literal('staying_in_place'),
      reason: z.enum(STAYING_REASONS).nullable(),
      ...VIEWED,
    }),
    z.object({ status: z.literal('unreachable'), note: z.string().nullable(), ...VIEWED }),
  ]),
]);
export type EvacuationStatusView = z.infer<typeof evacuationStatusViewSchema>;

/** What a refusal for a status that has since changed carries: the status as it is now. */
export const statusChangedDetailsSchema = z.object({ current: evacuationStatusViewSchema });
export type StatusChangedDetails = z.infer<typeof statusChangedDetailsSchema>;
