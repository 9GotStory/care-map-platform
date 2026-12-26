import { z } from 'zod';

/** A Service Unit as Care Map names it, by the code ThaiPHC gives it. */
export const serviceUnitSchema = z.object({ code: z.string(), name: z.string() });

export type ServiceUnit = z.infer<typeof serviceUnitSchema>;

export const serviceUnitsSchema = z.array(serviceUnitSchema);
