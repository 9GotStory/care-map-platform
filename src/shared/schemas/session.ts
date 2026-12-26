import { z } from 'zod';

export const roleSchema = z.enum(['district_health_office_staff']);

/** Who is signed in. A role of null is an account that is only a System Administrator. */
export const userSchema = z.object({
  name: z.string(),
  role: roleSchema.nullable(),
  isSystemAdministrator: z.boolean(),
});

export type User = z.infer<typeof userSchema>;
