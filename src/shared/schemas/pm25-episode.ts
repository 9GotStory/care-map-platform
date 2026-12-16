import { z } from 'zod';
import { subdistrictCodeSchema } from './master-data';

/** The most subdistricts an episode may name: more than any one district has. */
const MAX_EPISODE_SUBDISTRICTS = 100;

export const MAX_EPISODE_NAME_LENGTH = 100;
export const MAX_DISMISSAL_REASON_LENGTH = 500;

/** Confirming a proposed PM2.5 Episode (Spec #3 story 17): its name, and the area judged affected. */
export const confirmEpisodeSchema = z
  .object({
    name: z.string().trim().min(1).max(MAX_EPISODE_NAME_LENGTH),
    subdistrictCodes: z.array(subdistrictCodeSchema).min(1).max(MAX_EPISODE_SUBDISTRICTS),
  })
  .strict();
export type ConfirmEpisode = z.infer<typeof confirmEpisodeSchema>;

/** Dismissing a proposed PM2.5 Episode, with the reason it is kept under (Spec #3 story 18). */
export const dismissEpisodeSchema = z
  .object({ reason: z.string().trim().min(1).max(MAX_DISMISSAL_REASON_LENGTH) })
  .strict();
export type DismissEpisode = z.infer<typeof dismissEpisodeSchema>;
