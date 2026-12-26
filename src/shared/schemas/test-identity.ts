import { z } from 'zod';
import { userAccountStatusSchema, userSchema } from './session';

export const testSignInSchema = z.object({ email: z.email() });

/** The User Accounts a developer can choose from. */
export const testAccountsSchema = z.array(
  userSchema.extend({ email: z.email(), status: userAccountStatusSchema }),
);

export type TestAccount = z.infer<typeof testAccountsSchema>[number];
