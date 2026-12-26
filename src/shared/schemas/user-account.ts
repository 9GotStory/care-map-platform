import { z } from 'zod';
import { userAccountStatusSchema, userSchema, type User } from './session';

/** A User Account as a System Administrator sees it. */
export const userAccountSchema = userSchema.extend({
  id: z.number(),
  email: z.email(),
  status: userAccountStatusSchema,
});

export type UserAccount = z.infer<typeof userAccountSchema>;

export const userAccountsSchema = z.array(userAccountSchema);

const detailsSchema = userSchema.extend({ name: z.string().trim().min(1) });

/** An account that is neither staff nor a System Administrator could do nothing. */
export function hasRoleOrMark({
  role,
  isSystemAdministrator,
}: Pick<User, 'role' | 'isSystemAdministrator'>): boolean {
  return role !== null || isSystemAdministrator;
}

export const newUserAccountSchema = detailsSchema
  .extend({ email: z.string().trim().pipe(z.email()) })
  .refine(hasRoleOrMark);

export type NewUserAccount = z.infer<typeof newUserAccountSchema>;

export const userAccountDetailsSchema = detailsSchema.refine(hasRoleOrMark);

export type UserAccountDetails = z.infer<typeof userAccountDetailsSchema>;

export const userAccountStatusChangeSchema = z.object({ status: userAccountStatusSchema });
