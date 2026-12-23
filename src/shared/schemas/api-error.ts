import { z } from 'zod';
import { districtHealthOfficeSchema } from './district-health-office';

export const apiErrorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.unknown().optional(),
  }),
});

export type ApiErrorResponse = z.infer<typeof apiErrorSchema>;

/** What the not-approved page needs: the reference to read out, the office to contact, and whether to show the label. */
export const notApprovedDetailsSchema = z.object({
  signInReference: z.string(),
  syntheticDataLabel: z.boolean(),
  districtHealthOffice: districtHealthOfficeSchema,
});
export type NotApprovedDetails = z.infer<typeof notApprovedDetailsSchema>;

/** What the load-failure message needs of an unexpected error: the office to contact. */
export const loadFailureDetailsSchema = z.object({
  districtHealthOffice: districtHealthOfficeSchema,
});
export type LoadFailureDetails = z.infer<typeof loadFailureDetailsSchema>;
