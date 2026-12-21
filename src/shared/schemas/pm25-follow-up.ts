import { z } from 'zod';
import { unitFilterSchema } from './master-data';

/**
 * Where following a Person up stands in one PM2.5 Episode (Spec #3 story 34), in the order
 * they are always counted: not yet followed up first and on its own (story 30). There is no
 * "due" and no "overdue" (story 35).
 */
export const FOLLOW_UP_STATES = [
  'not_followed_up',
  'referral_pending',
  'followed_up',
  'unreachable',
] as const;
export type FollowUpState = (typeof FOLLOW_UP_STATES)[number];

/** How a follow-up was made. */
export type FollowUpChannel = 'phone' | 'home_visit';

/** What came of it: an attempt that did not reach the Person is still one (story 45). */
export type FollowUpResult = 'reached' | 'unreachable';

/**
 * The ways to order the list: by place, or by when each Person was last followed up. The
 * latter puts those never followed up first or last; it makes nobody due.
 */
export const FOLLOW_UP_SORTS = ['place', 'longest_ago', 'latest'] as const;
export type FollowUpSort = (typeof FOLLOW_UP_SORTS)[number];

/** Which of an episode's follow-up list to read, and in what order. */
export const followUpListQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).max(10_000).default(1),
    sort: z.enum(FOLLOW_UP_SORTS).default('place'),
    /** The people of this unit only, or those with none. A unit only ever sees its own. */
    unit: unitFilterSchema.optional(),
  })
  .strict();
export type FollowUpListQuery = z.infer<typeof followUpListQuerySchema>;

/** How a Warning-sign Screening item is answered. */
export const SCREENING_ANSWERS = ['yes', 'no'] as const;
export type ScreeningAnswer = (typeof SCREENING_ANSWERS)[number];

export const MAX_REFERRAL_DESCRIPTION_LENGTH = 200;

/** Where a follow-up referred the Person: a Service Unit or hospital of master data, or elsewhere in words. */
export const referralSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('service_unit'), serviceUnitId: z.string().min(1).max(100) }),
  z.strictObject({
    kind: z.literal('other'),
    description: z.string().trim().min(1).max(MAX_REFERRAL_DESCRIPTION_LENGTH),
  }),
]);
export type Referral = z.infer<typeof referralSchema>;

const CHANNELS = ['phone', 'home_visit'] as const satisfies readonly FollowUpChannel[];

/** Codes chosen from a declared list, each at most once. */
const chosenCodes = z
  .array(z.string().min(1).max(50))
  .max(20)
  .refine((codes) => new Set(codes).size === codes.length);

/** What a follow-up that reached the Person holds besides how and when. */
const REACHED = {
  result: z.literal('reached'),
  advice: chosenCodes,
  measures: chosenCodes,
  /** Only as far as the items in force ask (story 47), keyed to their version. */
  screening: z
    .strictObject({
      version: z.string().min(1).max(100),
      answers: z
        .array(
          z.strictObject({ item: z.string().min(1).max(50), answer: z.enum(SCREENING_ANSWERS) }),
        )
        .min(1)
        .max(30)
        .refine((answers) => new Set(answers.map(({ item }) => item)).size === answers.length),
    })
    .optional(),
  referral: referralSchema.optional(),
};

/**
 * What a follow-up holds, after what names it: one that did not reach the Person holds only how
 * and when it was tried. Nothing in it is a diagnosis or a treatment (story 55).
 */
const followUpValues = <Naming extends z.ZodRawShape>(naming: Naming) => {
  const common = {
    ...naming,
    channel: z.enum(CHANNELS),
    /** When it happened, if not now: earlier is fine, later is refused by the server's clock. */
    effectiveAt: z.iso.datetime({ offset: true }).optional(),
  };
  return z.discriminatedUnion('result', [
    z.strictObject({ ...common, ...REACHED }),
    z.strictObject({ ...common, result: z.literal('unreachable') }),
  ]);
};

/** Recording a follow-up of a Person within an open PM2.5 Episode (Spec #3 stories 44–51). */
export const recordFollowUpSchema = followUpValues({
  /** Made by the client, so that saving the same follow-up twice records it once. */
  record: z.uuid(),
  /** The Person, by the handle the episode's list gave. */
  person: z.string().min(1).max(512),
});
export type RecordFollowUp = z.infer<typeof recordFollowUpSchema>;

/**
 * What became of a referral, recorded later in the same history (Spec #3 story 49), naming the
 * follow-up by the handle its Person's history gave.
 */
export const recordReferralOutcomeSchema = z.strictObject({
  referral: z.string().min(1).max(512),
  outcome: z.string().min(1).max(50),
  effectiveAt: z.iso.datetime({ offset: true }).optional(),
});
export type RecordReferralOutcome = z.infer<typeof recordReferralOutcomeSchema>;

export const MAX_CORRECTION_REASON_LENGTH = 200;

/**
 * Putting a mistaken follow-up right (Spec #3 story 52): every value as it should have been, and
 * why. The original is kept; an Effective Time left out stays as it was.
 */
export const correctFollowUpSchema = followUpValues({
  /** Made by the client, so that saving the same correction twice records it once. */
  correction: z.uuid(),
  /** The follow-up, by the handle its Person's history gave. */
  record: z.string().min(1).max(512),
  reason: z.string().trim().min(1).max(MAX_CORRECTION_REASON_LENGTH),
});
export type CorrectFollowUp = z.infer<typeof correctFollowUpSchema>;
