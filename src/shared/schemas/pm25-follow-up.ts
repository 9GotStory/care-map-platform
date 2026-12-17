import { z } from 'zod';
import { serviceUnitIdSchema } from './master-data';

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
    unit: z.union([z.literal('unassigned'), serviceUnitIdSchema]).optional(),
  })
  .strict();
export type FollowUpListQuery = z.infer<typeof followUpListQuerySchema>;
