import { z } from 'zod';

export const apiErrorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.unknown().optional(),
  }),
});

export type ApiErrorResponse = z.infer<typeof apiErrorSchema>;

/** What the not-approved page needs: the reference to read out, and whether to show the label. */
export const notApprovedDetailsSchema = z.object({
  signInReference: z.string(),
  syntheticDataLabel: z.boolean(),
});
export type NotApprovedDetails = z.infer<typeof notApprovedDetailsSchema>;
