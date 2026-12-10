import { z } from 'zod';
import { accessSchema, reasonSchema } from './access';

/** A Pending Sign-in binds for this many days from its last sign-in (ADR-0037). */
export const PENDING_SIGN_IN_DAYS = 7;

/** A User Account's ID. */
export const userIdSchema = z.uuid();

/** The reference a person reads off the not-approved page, with or without its dash. */
export const signInReferenceSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z2-9]{4}-?[A-Z2-9]{4}$/)
  .transform((value) => (value.includes('-') ? value : `${value.slice(0, 4)}-${value.slice(4)}`));

/** What binds a sign-in: the reference first, the email only as a cross-check. */
const binding = { signInReference: signInReferenceSchema, email: z.email().max(254) };

export const createAccountSchema = accessSchema
  .extend({
    displayName: z.string().trim().min(1).max(100),
    reason: reasonSchema,
    ...binding,
  })
  .strict();
export type CreateAccount = z.input<typeof createAccountSchema>;

export const changeAccessSchema = accessSchema.extend({ reason: reasonSchema }).strict();
export type ChangeAccess = z.input<typeof changeAccessSchema>;

export const ACCOUNT_STATUSES = ['approved', 'suspended'] as const;
export type AccountStatus = (typeof ACCOUNT_STATUSES)[number];

export const changeStatusSchema = z
  .object({ status: z.enum(ACCOUNT_STATUSES), reason: reasonSchema })
  .strict();
export type ChangeStatus = z.input<typeof changeStatusSchema>;

export const linkIdentitySchema = z.object({ reason: reasonSchema, ...binding }).strict();
export type LinkIdentity = z.input<typeof linkIdentitySchema>;

/** Another System Administrator's decision on a waiting grant request (ADR-0038). */
export const grantDecisionSchema = z
  .object({
    /** The request the decider saw; a different one waiting in its place is not decided. */
    requestId: z.string().trim().min(1).max(100),
    reason: reasonSchema,
  })
  .strict();
export type GrantDecision = z.input<typeof grantDecisionSchema>;
