import { z } from 'zod';
import { serviceUnitSchema } from './service-unit';

export const roleSchema = z.enum(['district_health_office_staff', 'service_unit_staff']);

export const userAccountStatusSchema = z.enum(['open', 'closed']);

export type UserAccountStatus = z.infer<typeof userAccountStatusSchema>;

/** Who is signed in. A role of null is an account that is only a System Administrator. */
export const userSchema = z.object({
  name: z.string(),
  role: roleSchema.nullable(),
  isSystemAdministrator: z.boolean(),
  /** Where Service Unit Staff work. Null for everyone else. */
  serviceUnit: serviceUnitSchema.nullable(),
});

export type User = z.infer<typeof userSchema>;
