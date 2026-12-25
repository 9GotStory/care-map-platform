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
 * responsible for. Withdrawing one (Spec #4 story 110; #59): the unit that asked, for as long
 * as it waits, whoever is responsible by then. Listing them (story 115): each unit its own.
 */
export const TRANSFER_ACTIONS = {
  request: 'transfer.request',
  withdraw: 'transfer.withdraw',
  listOwn: 'transfer.list-own',
} as const;

/**
 * Deciding a Transfer request, and transferring directly without one (Spec #4 stories 112–114;
 * #59): District Health Office Staff.
 */
export const TRANSFER_DECISION_ACTIONS = {
  approve: 'transfer.approve',
  reject: 'transfer.reject',
  perform: 'transfer.perform',
} as const;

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

/**
 * Recording that a Person moved out, and ending what should end on leaving, item by item (#22; #1
 * story 115), by the Primary Responsible Unit or the District Health Office.
 */
export const MOVED_OUT_ACTIONS = {
  record: 'registration-status.record-moved-out',
  endResidence: 'residence.end',
  endMembership: 'membership.end',
  endResponsibleUnit: 'responsible-unit.end',
  endSupportingUnit: 'supporting-unit.end',
} as const;

/**
 * Making a Person Active again (#22; #1 story 116), by whoever reaches them: the Primary
 * Responsible Unit while there is one, or the District Health Office.
 */
export const RETURN_ACTIONS = {
  returnToActive: 'registration-status.return-to-active',
} as const;

const PERSON_WORK = [
  ...Object.values(PERSON_ACTIONS),
  ...Object.values(DWELLING_ACTIONS),
  ...Object.values(ADL_ACTIONS),
  ...Object.values(CARE_NETWORK_ACTIONS),
  ...Object.values(DEVICE_ACTIONS),
  ...Object.values(CONTACT_NUMBER_ACTIONS),
  ...Object.values(DEATH_ACTIONS),
  ...Object.values(MOVED_OUT_ACTIONS),
  ...Object.values(RETURN_ACTIONS),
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

/**
 * Setting a Person Inactive (#22; Spec #4 decision 4): District Health Office Staff, who decide
 * a Registration Review.
 */
export const INACTIVE_ACTIONS = { set: 'registration-status.set-inactive' } as const;

/**
 * Marking a record Registered in Error and reversing it (#22; #1 stories 22, 117): District Health
 * Office Staff who also hold the Registry Steward permission set, which the routes ask for.
 */
export const REGISTERED_IN_ERROR_ACTIONS = {
  preview: 'registration-status.preview-registered-in-error',
  mark: 'registration-status.mark-registered-in-error',
  previewReversal: 'registration-status.preview-registered-in-error-reversal',
  reverse: 'registration-status.reverse-registered-in-error',
} as const;

/**
 * Data Disposition of a Person (ADR-0011; #25): District Health Office Staff. Approving also needs
 * the disposition approver permission set, which the routes ask for (OI-52).
 */
export const DISPOSITION_ACTIONS = {
  read: 'disposition.read',
  preview: 'disposition.preview',
  review: 'disposition.review',
  approve: 'disposition.approve',
} as const;

/** What a Transfer request cancelled by a death or an error is recorded as (#59): granted to no role. */
export const CANCEL_TRANSFER_AUDIT_ACTION = 'transfer.cancel';

/** What the registry records its own final step as (#25): the system's doing, granted to no role. */
export const COMPLETE_DISPOSITION_AUDIT_ACTION = 'disposition.complete';

const UNIT_WORK = Object.values(TRANSFER_ACTIONS);

const OFFICE_WORK = [
  ...Object.values(QUEUE_ACTIONS),
  ...Object.values(TRANSFER_DECISION_ACTIONS),
  ...Object.values(DEATH_CORRECTION_ACTIONS),
  ...Object.values(INACTIVE_ACTIONS),
  ...Object.values(REGISTERED_IN_ERROR_ACTIONS),
  ...Object.values(DISPOSITION_ACTIONS),
];

export const REGISTRY_PERMISSIONS: ModulePermissions = {
  namespace: 'registry',
  actions: [...PERSON_WORK, ...UNIT_WORK, ...OFFICE_WORK],
  roleGrants: {
    service_unit_staff: [...PERSON_WORK, ...UNIT_WORK],
    district_health_office_staff: [...PERSON_WORK, ...OFFICE_WORK],
  },
};
