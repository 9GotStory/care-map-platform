import { z } from 'zod';

/** The names of the District Health Office a Deployment serves, from its configuration (DEC-020). */
export const districtHealthOfficeSchema = z.object({
  name: z.string(),
  shortName: z.string(),
});
export type DistrictHealthOffice = z.infer<typeof districtHealthOfficeSchema>;
