import { z } from 'zod';

/** Enrolling a Person already in the registry in a Flood Event (#34), by their session-bound handle. */
export const emergencyEnrollmentSchema = z.object({ person: z.string().min(1).max(512) }).strict();
export type EmergencyEnrollment = z.infer<typeof emergencyEnrollmentSchema>;
