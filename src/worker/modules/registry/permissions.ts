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

const PERSON_WORK = [
  ...Object.values(PERSON_ACTIONS),
  ...Object.values(DWELLING_ACTIONS),
  ...Object.values(ADL_ACTIONS),
];

/**
 * District Health Office queue work (Spec #4, Permissions; decision 4): seeing the
 * งานของ สสอ. queues and deciding their items. District Health Office Staff only;
 * Service Unit Staff and a System Administrator hold none of it.
 */
export const QUEUE_ACTIONS = {
  read: 'queue.read',
  assignUnit: 'queue.assign-unit',
} as const;

const QUEUE_WORK = Object.values(QUEUE_ACTIONS);

export const REGISTRY_PERMISSIONS: ModulePermissions = {
  namespace: 'registry',
  actions: [...PERSON_WORK, ...QUEUE_WORK],
  roleGrants: {
    service_unit_staff: PERSON_WORK,
    district_health_office_staff: [...PERSON_WORK, ...QUEUE_WORK],
  },
};
