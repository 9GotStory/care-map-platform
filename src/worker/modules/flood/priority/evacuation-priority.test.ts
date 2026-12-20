import { describe, expect, it } from 'vitest';
import type { PriorityLevel } from '@shared/schemas/evacuation-priority';
import type { PriorityFacts } from './criteria';
import { calculatePriority } from './evacuation-priority';
import { SYNTHETIC_PRIORITY_CRITERIA_1 } from './synthetic-priority-criteria';

/**
 * The Evacuation Priority calculation as a pure domain function, free of the Cloudflare
 * runtime (ADR-0012; Spec #2, Testing Decisions), under the made-up criteria the Product
 * Owner approved for Synthetic Data (2026-12-19, #31). Expected levels come from those rules
 * as stated, not from the code.
 */

const SOUND: PriorityFacts = {
  medicalDeviceDependency: { state: 'none' },
  adl: { state: 'assessed', level: 'socially_active', provisional: false },
  caregiver: { state: 'recorded' },
};

const VERSION = 'evacuation-priority-synthetic-1';

describe('the Evacuation Priority of a Person (Spec #2 story 53)', () => {
  it('is not calculable with no criteria in force, and says so', () => {
    expect(calculatePriority(undefined, SOUND)).toEqual({
      state: 'not_calculable',
      reasons: ['no_criteria'],
      criteriaVersion: null,
    });
  });

  it.each([
    ['relies on a medical device', { medicalDeviceDependency: { state: 'recorded', devices: ['oxygen_concentrator'] } }, 'high'],
    ['is bed-bound', { adl: { state: 'assessed', level: 'bed_bound', provisional: false } }, 'high'],
    ['is home-bound', { adl: { state: 'assessed', level: 'home_bound', provisional: true } }, 'mid'],
    ['has no caregiver', { caregiver: { state: 'no_caregiver' } }, 'mid'],
    ['is none of these', {}, 'low'],
  ] satisfies [string, Partial<PriorityFacts>, PriorityLevel][])('is %s', (_, facts, level) => {
    expect(calculatePriority(SYNTHETIC_PRIORITY_CRITERIA_1, { ...SOUND, ...facts })).toEqual({
      state: 'calculated',
      level,
      criteriaVersion: VERSION,
    });
  }); // prettier-ignore

  it('is not calculable, with every reason, where a fact it needs is not recorded', () => {
    expect(
      calculatePriority(SYNTHETIC_PRIORITY_CRITERIA_1, {
        ...SOUND,
        medicalDeviceDependency: { state: 'not_recorded' },
        adl: { state: 'unknown' },
        caregiver: { state: 'not_recorded' },
      }),
    ).toEqual({
      state: 'not_calculable',
      reasons: ['devices_not_recorded', 'adl_not_assessed', 'caregiver_not_recorded'],
      criteriaVersion: VERSION,
    });
    expect(
      calculatePriority(SYNTHETIC_PRIORITY_CRITERIA_1, {
        ...SOUND,
        adl: { state: 'not_assessed' },
      }),
    ).toMatchObject({ state: 'not_calculable', reasons: ['adl_not_assessed'] });
    // A caregiver not recorded may be none at all, which would make it mid (Product Owner, 2026-12-20).
    expect(
      calculatePriority(SYNTHETIC_PRIORITY_CRITERIA_1, {
        ...SOUND,
        caregiver: { state: 'not_recorded' },
      }),
    ).toMatchObject({ state: 'not_calculable', reasons: ['caregiver_not_recorded'] });
  });

  // What is not recorded could only raise it, and nothing is above high (story 55).
  it('is high when what is known makes it so, whatever else is not recorded', () => {
    expect(
      calculatePriority(SYNTHETIC_PRIORITY_CRITERIA_1, {
        ...SOUND,
        medicalDeviceDependency: { state: 'not_recorded' },
        adl: { state: 'assessed', level: 'bed_bound', provisional: false },
        caregiver: { state: 'not_recorded' },
      }),
    ).toMatchObject({ state: 'calculated', level: 'high' });
  });
});
