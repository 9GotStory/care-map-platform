import type { EpisodeRules } from './criteria';

/** Made up (Product Owner, 2026-12-16): no health threshold, and nothing to do with any standard. */
const SYNTHETIC_LEVEL = 33.3;

/** Episode rules to build and test with, until the health officer approves real ones (OI-26). */
export const SYNTHETIC_EPISODE_RULES_1: EpisodeRules = {
  version: 'episode-rules-synthetic-1',
  // Approved for use with Synthetic Data only, by the Product Owner in the health officer's place.
  status: 'approved',
  approverRole: 'health_officer',
  approvedOn: '2026-12-16',
  synthetic: true,
  start: {
    statement: `ค่าเฉลี่ย 1 ชั่วโมงล่าสุดถึง ${SYNTHETIC_LEVEL} มคก./ลบ.ม.`,
    windowHours: 2,
    triggeringReadings(readings) {
      const latest = readings.find(({ averagingPeriod }) => averagingPeriod === '1h');
      return latest && latest.value >= SYNTHETIC_LEVEL ? [latest] : [];
    },
  },
  end: {
    statement: `ค่าเฉลี่ย 1 ชั่วโมงล่าสุดต่ำกว่า ${SYNTHETIC_LEVEL} มคก./ลบ.ม. ทุกตำบลในพื้นที่`,
  },
  hoursBeforeProposingAgain: 24,
};
