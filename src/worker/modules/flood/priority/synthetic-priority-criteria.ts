import type { PriorityGap, PriorityLevel } from '@shared/schemas/evacuation-priority';
import type { PriorityCriteria, PriorityFacts } from './criteria';

/** The level the facts that are known give, before what is not recorded is weighed. */
function levelOf({ medicalDeviceDependency, adl, caregiver }: PriorityFacts): PriorityLevel {
  const dependency = adl.state === 'assessed' ? adl.level : null;
  if (medicalDeviceDependency.state === 'recorded' || dependency === 'bed_bound') return 'high';
  if (dependency === 'home_bound' || caregiver.state === 'no_caregiver') return 'mid';
  return 'low';
}

/**
 * Evacuation Priority criteria to build and test with, until the health officer supplies real
 * ones (OI-25). Made up and approved for Synthetic Data only (Product Owner, 2026-12-19, #31);
 * nothing to do with any standard. They read no flood situation: no Dwelling can be assessed
 * until #39.
 */
export const SYNTHETIC_PRIORITY_CRITERIA_1: PriorityCriteria = {
  version: 'evacuation-priority-synthetic-1',
  approval: 'provisional',
  synthetic: true,
  inputs: ['dependency', 'devices', 'care_network'],
  levels: ['high', 'mid', 'low'],
  order: ['high', 'not_calculable', 'mid', 'low'],
  statement:
    'สูง: พึ่งพาอุปกรณ์ทางการแพทย์ หรือติดเตียง · กลาง: ติดบ้าน หรือไม่มีผู้ดูแล · ต่ำ: นอกนั้น · ' +
    'ยังคำนวณไม่ได้ เมื่อยังไม่บันทึกอุปกรณ์ ยังไม่ประเมิน ADL หรือยังไม่บันทึกผู้ดูแล ' +
    'เว้นแต่ที่ทราบแล้วทำให้เป็นสูง',
  calculate(facts) {
    const level = levelOf(facts);
    const reasons: PriorityGap[] = [];
    if (facts.medicalDeviceDependency.state === 'not_recorded')
      reasons.push('devices_not_recorded');
    if (facts.adl.state !== 'assessed') reasons.push('adl_not_assessed');
    // Not recorded may be none at all (Product Owner, 2026-12-20).
    if (facts.caregiver.state === 'not_recorded') reasons.push('caregiver_not_recorded');
    // What is not recorded could only raise it: high stands, anything lower is not known (story 55).
    return level === 'high' || reasons.length === 0
      ? { state: 'calculated', level }
      : { state: 'not_calculable', reasons };
  },
};
