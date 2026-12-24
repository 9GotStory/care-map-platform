import { z } from 'zod';
import { subdistrictCodeSchema } from './master-data';

/** The most subdistricts an episode may name: more than any one district has. */
const MAX_EPISODE_SUBDISTRICTS = 100;

/** Whether two areas are the same subdistricts, in whatever order; neither names one twice. */
export const sameArea = (codes: readonly string[], others: readonly string[]) =>
  codes.length === others.length && codes.every((code) => others.includes(code));

export const MAX_EPISODE_NAME_LENGTH = 100;
export const MAX_DISMISSAL_REASON_LENGTH = 500;
export const MAX_AREA_REASON_LENGTH = 500;

const episodeAreaSchema = z.array(subdistrictCodeSchema).min(1).max(MAX_EPISODE_SUBDISTRICTS);

/** Confirming a proposed PM2.5 Episode (Spec #3 story 17): its name, and the area judged affected. */
export const confirmEpisodeSchema = z
  .object({
    name: z.string().trim().min(1).max(MAX_EPISODE_NAME_LENGTH),
    subdistrictCodes: episodeAreaSchema,
  })
  .strict();
export type ConfirmEpisode = z.infer<typeof confirmEpisodeSchema>;

/** Dismissing a proposed PM2.5 Episode, with the reason it is kept under (Spec #3 story 18). */
export const dismissEpisodeSchema = z
  .object({ reason: z.string().trim().min(1).max(MAX_DISMISSAL_REASON_LENGTH) })
  .strict();
export type DismissEpisode = z.infer<typeof dismissEpisodeSchema>;

/**
 * Adjusting an open PM2.5 Episode's area (Spec #3 story 25): the whole area as it is to be, why,
 * and the version of the episode it was decided on, so that no change overwrites one unseen.
 */
export const adjustEpisodeAreaSchema = z
  .object({
    subdistrictCodes: episodeAreaSchema,
    reason: z.string().trim().min(1).max(MAX_AREA_REASON_LENGTH),
    version: z.int().min(1),
  })
  .strict();
export type AdjustEpisodeArea = z.infer<typeof adjustEpisodeAreaSchema>;
