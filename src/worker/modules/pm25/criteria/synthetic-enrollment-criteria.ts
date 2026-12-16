import type { EnrollmentCriteria } from './criteria';

/**
 * Enrollment Criteria to build and test with, until the health officer approves real ones
 * (OI-26). Made up (Product Owner, 2026-12-16): relying on a device that helps with breathing.
 */
export const SYNTHETIC_ENROLLMENT_CRITERIA_1: EnrollmentCriteria = {
  version: 'enrollment-synthetic-1',
  status: 'approved',
  approverRole: 'product_owner',
  approvedOn: '2026-12-16',
  synthetic: true,
  statement: 'พึ่งพาเครื่องผลิตออกซิเจน ถังออกซิเจน หรือเครื่องช่วยหายใจอยู่ตอนนี้',
  acceptedDevices: ['oxygen_concentrator', 'oxygen_cylinder', 'home_ventilator'],
};
