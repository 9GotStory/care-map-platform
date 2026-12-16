import { PM25_EPISODE_PROPOSED, PM25_MODULE } from '@shared/modules/pm25';
import type { ScheduledJobContext } from '../../../platform/modules/scheduled-jobs';
import {
  ChangeRefusedError,
  commitChange,
  type ExpectedRefusal,
} from '../../../platform/transactions';
import type { AirQualityProvider } from '../air-quality/provider';
import { readingsSince, type StoredReading } from '../air-quality/reading-repository';
import { freshnessOf } from '../air-quality/reading-state';
import { inForce, type DeclaredCriteria, type EpisodeRules } from '../criteria/criteria';
import { currentEpisode, lastDismissedAt, proposalStatements } from './episode-repository';

const HOUR_MS = 3_600_000;

/** Another retrieval proposed first; the database refused this proposal, whole. */
const PROPOSED_MEANWHILE: ExpectedRefusal = {
  matches: /pm25_episode_one_at_a_time/,
  code: 'EPISODE_ALREADY_OPEN',
  message: 'A PM2.5 Episode is already proposed or confirmed',
};

/**
 * The readings that meet the start rule now, in the order of their subdistricts' codes. The
 * latest of a subdistrict's must be Current: Stale air says nothing of now, whatever the rules.
 */
export async function readingsMeetingStartRule(
  db: D1Database,
  { start }: EpisodeRules,
  { sourceId, updateIntervalMinutes }: AirQualityProvider,
  now: number,
): Promise<StoredReading[]> {
  const since = new Date(now - start.windowHours * HOUR_MS).toISOString();
  const readings = await readingsSince(db, sourceId, since);
  const codes = [...new Set(readings.map(({ subdistrictCode }) => subdistrictCode))].sort();
  return codes.flatMap((code) => {
    const triggers = start.triggeringReadings(
      readings.filter(({ subdistrictCode }) => subdistrictCode === code),
    );
    const current = triggers.some(
      ({ dataTime }) => freshnessOf(dataTime, updateIntervalMinutes, now) === 'current',
    );
    return current ? triggers : [];
  });
}

/**
 * Proposes a PM2.5 Episode where the stored readings meet the episode rules in force. A
 * proposal only alerts Event Coordinators: it enrols nobody, contacts nobody and grants
 * nothing (BEH-046).
 */
export async function proposeEpisode(
  criteria: DeclaredCriteria,
  provider: AirQualityProvider,
  { db, configuration, now, newId, audit, outbox }: ScheduledJobContext,
): Promise<void> {
  const rules = inForce(criteria.episode_rules, configuration);
  // One episode at a time: while one waits or stands, what else qualifies shows on the watch view.
  if (!rules || (await currentEpisode(db))) return;
  const at = now();
  const dismissedAt = await lastDismissedAt(db);
  const holdUntil =
    dismissedAt === null ? 0 : Date.parse(dismissedAt) + rules.hoursBeforeProposingAgain * HOUR_MS;
  if (at < holdUntil) return;
  const triggers = await readingsMeetingStartRule(db, rules, provider, at);
  if (triggers.length === 0) return;
  const episodeId = newId();
  try {
    await commitChange(db, {
      changes: proposalStatements(db, {
        episodeId,
        rulesVersion: rules.version,
        proposedAt: new Date(at).toISOString(),
        sourceId: provider.sourceId,
        triggers,
      }),
      events: [
        outbox.event({
          ...PM25_EPISODE_PROPOSED,
          aggregateId: episodeId,
          aggregateVersion: 1,
          payload: {
            status: 'proposed',
            subdistrictCodes: [...new Set(triggers.map(({ subdistrictCode }) => subdistrictCode))],
          },
        }),
      ],
      audit,
      entry: {
        moduleId: PM25_MODULE.moduleId,
        action: 'episode.propose',
        outcome: 'granted',
        targetReference: episodeId,
      },
      refusals: [PROPOSED_MEANWHILE],
    });
  } catch (error) {
    // Recorded as refused: the proposal that stands is the one staff see.
    if (!(error instanceof ChangeRefusedError)) throw error;
  }
}
