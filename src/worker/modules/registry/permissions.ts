import type { ModulePermissions } from '../../platform/authorization/authorization';

/**
 * The registry's permissions (ADR-0009, ADR-0015), decided by the central
 * service. Service Unit Staff and District Health Office Staff hold them; the
 * Platform decides whose Persons each reaches. A System Administrator reaches no
 * Person (BEH-004).
 */
export const PERSON_ACTIONS = {
  register: 'person.register',
  list: 'person.list',
  read: 'person.read',
  search: 'person.search',
  relocate: 'person.relocate',
} as const;

/** Dwelling work (#17): choosing a Dwelling someone in scope lives at, and correcting it. */
export const DWELLING_ACTIONS = {
  list: 'dwelling.list',
  read: 'dwelling.read',
  correct: 'dwelling.correct',
} as const;

/**
 * ADL work (#15): recording a new ADL Assessment, and marking one recorded in
 * error. Who may mark which assessment is decided with the assessment (story 99).
 */
export const ADL_ACTIONS = {
  record: 'adl.record',
  markInError: 'adl.mark-in-error',
} as const;

/**
 * Care Network work (#16): Caregivers, the Primary Caregiver, Health Volunteers
 * and the No Caregiver fact, each a named operation with its own audit action.
 */
export const CARE_NETWORK_ACTIONS = {
  addCaregiver: 'care-network.add-caregiver',
  endCaregiver: 'care-network.end-caregiver',
  setPrimaryCaregiver: 'care-network.set-primary-caregiver',
  recordNoCaregiver: 'care-network.record-no-caregiver',
  addHealthVolunteer: 'care-network.add-health-volunteer',
  endHealthVolunteer: 'care-network.end-health-volunteer',
} as const;

/** Medical Device Dependency work (#16): a device added or ended, and No Device. */
export const DEVICE_ACTIONS = {
  add: 'device.add',
  end: 'device.end',
  recordNoDevice: 'device.record-no-device',
} as const;

/** Contact number work (#16): a number added or ended, under Field-level Access to contact. */
export const CONTACT_NUMBER_ACTIONS = {
  add: 'contact-number.add',
  end: 'contact-number.end',
} as const;

/**
 * Requesting a Transfer (#20): Service Unit Staff, for a Person their unit is
 * responsible for. The District Health Office decides requests and transfers
 * directly instead (Spec #4; #59).
 */
export const TRANSFER_ACTIONS = { request: 'transfer.request' } as const;

/**
 * Recording a death (#21; ADR-0008): an unconfirmed report, or the death confirmed once its
 * consequences were seen, by the Primary Responsible Unit or the District Health Office.
 */
export const DEATH_ACTIONS = {
  report: 'death.report',
  preview: 'death.preview',
  confirm: 'death.confirm',
} as const;

/**
 * Correcting a mistaken record of death and restoring what it ended, item by item (#21; #1
 * story 114): District Health Office Staff, as proposed while the holder is open (OI-52).
 */
export const DEATH_CORRECTION_ACTIONS = {
  correct: 'death.correct',
  restoreResidence: 'residence.restore',
  restoreMembership: 'membership.restore',
  restoreResponsibleUnit: 'responsible-unit.restore',
  restoreSupportingUnit: 'supporting-unit.restore',
} as const;

const PERSON_WORK = [
  ...Object.values(PERSON_ACTIONS),
  ...Object.values(DWELLING_ACTIONS),
  ...Object.values(ADL_ACTIONS),
  ...Object.values(CARE_NETWORK_ACTIONS),
  ...Object.values(DEVICE_ACTIONS),
  ...Object.values(CONTACT_NUMBER_ACTIONS),
  ...Object.values(DEATH_ACTIONS),
];

/**
 * District Health Office queue work (Spec #4, Permissions; decision 4): seeing the
 * งานของ สสอ. queues and deciding their items. District Health Office Staff only;
 * Service Unit Staff and a System Administrator hold none of it.
 */
export const QUEUE_ACTIONS = {
  read: 'queue.read',
  assignUnit: 'queue.assign-unit',
  decideItem: 'queue.decide-item',
  markNotSame: 'queue.mark-not-same',
} as const;

const UNIT_WORK = Object.values(TRANSFER_ACTIONS);

const OFFICE_WORK = [...Object.values(QUEUE_ACTIONS), ...Object.values(DEATH_CORRECTION_ACTIONS)];

export const REGISTRY_PERMISSIONS: ModulePermissions = {
  namespace: 'registry',
  actions: [...PERSON_WORK, ...UNIT_WORK, ...OFFICE_WORK],
  roleGrants: {
    service_unit_staff: [...PERSON_WORK, ...UNIT_WORK],
    district_health_office_staff: [...PERSON_WORK, ...OFFICE_WORK],
  },
};
