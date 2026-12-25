import { MASTER_DATA_KINDS } from '../schemas/master-data';
import { moduleIdSchema } from '../schemas/modules';
import { REGISTRATION_STATUSES } from '../schemas/person';
import { ITEM_OUTCOMES, TRANSFER_OUTCOMES } from '../schemas/work-queues';
import { VULNERABILITY_GROUPS } from './adl-criteria';

/**
 * What the registry's backend and frontend manifests share (ADR-0015): the
 * Module ID they agree on and the name it is shown under.
 */
export const REGISTRY_MODULE = {
  moduleId: moduleIdSchema.parse('registry'),
  displayName: 'ทะเบียนกลุ่มเปราะบาง',
} as const;

/** Where the registry serves its master data, under its Module path (#9). */
export const REGISTRY_MASTER_DATA_PATH = '/master-data';

/**
 * The Domain Event written with every master data change: the kind and its code as the
 * aggregate (`kind:code`), the new version as the aggregate version, and the kind alone as
 * its payload (BEH-063). Nothing subscribes yet.
 */
export const MASTER_DATA_CHANGED = {
  eventType: 'registry.master-data-changed',
  schemaVersion: 1,
  payloadSchema: { kind: { kind: 'code', oneOf: MASTER_DATA_KINDS } },
} as const;

/** Where the registry serves its Persons, under its Module path (#12). */
export const REGISTRY_PEOPLE_PATH = '/people';

/** Where the registry serves the master data registration chooses from (#12). */
export const REGISTRY_REGISTRATION_OPTIONS_PATH = '/registration-options';

/** Where the registry serves the subdistrict boundaries every map is drawn on (#32). */
export const REGISTRY_BOUNDARIES_PATH = '/boundaries';

/**
 * The Domain Event written with every registration: the Person ID as the
 * aggregate, version 1, and nothing else (BEH-063).
 */
export const PERSON_REGISTERED = {
  eventType: 'registry.person-registered',
  schemaVersion: 1,
  payloadSchema: {},
};

/** Where the registry serves the Dwellings a registration or Relocation chooses from (#17). */
export const REGISTRY_DWELLINGS_PATH = '/dwellings';

/**
 * The Domain Event written with every Relocation: the Person ID as the aggregate,
 * and as its version the Residence version that begins (registration's version 1
 * is the first Residence), and nothing else. It may prompt a review; it never
 * causes a Transfer (ADR-0007).
 */
export const PERSON_RELOCATED = {
  eventType: 'registry.person-relocated',
  schemaVersion: 1,
  payloadSchema: {},
};

/**
 * The Domain Event written with every Dwelling Correction: the Dwelling ID as the
 * aggregate, the address version it writes as the version, and nothing else. It
 * may prompt a review of what was assessed at the Dwelling (ADR-0023).
 */
export const DWELLING_CORRECTED = {
  eventType: 'registry.dwelling-corrected',
  schemaVersion: 1,
  payloadSchema: {},
};

/** Where the registry serves the District Health Office's work queues (Spec #4; #53). */
export const REGISTRY_WORK_QUEUES_PATH = '/work-queues';

/** Where the Transfer requests a unit made are served to that unit, under the registry's path (#59). */
export const REGISTRY_TRANSFER_REQUESTS_PATH = '/transfer-requests';

/**
 * The Domain Event written with every change of Primary Responsible Unit (Spec #4,
 * Events): the Person ID as the aggregate, the Care Responsibility version it
 * writes as the version, and nothing else (BEH-063).
 */
export const CARE_RESPONSIBILITY_CHANGED = {
  eventType: 'registry.care-responsibility-changed',
  schemaVersion: 1,
  payloadSchema: {},
};

/**
 * The Domain Event written with every ADL Assessment recorded after registration
 * (#15): the Person ID as the aggregate, how many assessments the Person now has
 * as the version, and nothing else (BEH-063). No score and no level travel in it.
 */
export const ADL_ASSESSMENT_RECORDED = {
  eventType: 'registry.adl-assessment-recorded',
  schemaVersion: 1,
  payloadSchema: {},
};

/**
 * The Domain Events written when a Vulnerability Membership begins or ends from
 * the Current Assessment (Spec #1, Events): the Person ID as the aggregate, the
 * membership version it writes as the version, and the group as its only payload.
 * Ending a membership ends no Module Enrollment by itself (ADR-0002, ADR-0005).
 */
export const MEMBERSHIP_STARTED = {
  eventType: 'registry.membership-started',
  schemaVersion: 1,
  payloadSchema: { vulnerabilityGroup: { kind: 'code', oneOf: VULNERABILITY_GROUPS } },
} as const;
export const MEMBERSHIP_ENDED = {
  eventType: 'registry.membership-ended',
  schemaVersion: 1,
  payloadSchema: { vulnerabilityGroup: { kind: 'code', oneOf: VULNERABILITY_GROUPS } },
} as const;

/**
 * The Domain Event written when an ADL Assessment is marked recorded in error
 * (#15): the Person ID as the aggregate, how many of their assessments are now in
 * error as the version, and nothing else (BEH-063).
 */
export const ADL_ASSESSMENT_MARKED_IN_ERROR = {
  eventType: 'registry.adl-assessment-marked-in-error',
  schemaVersion: 1,
  payloadSchema: {},
};

/**
 * The Domain Event written with every Care Network change (#16): a Caregiver or
 * Health Volunteer added or ended, the Primary Caregiver set, No Caregiver
 * recorded. The Person ID as the aggregate, how many Care Network facts the Person
 * now has as the version, and nothing else (BEH-063).
 */
export const CARE_NETWORK_CHANGED = {
  eventType: 'registry.care-network-changed',
  schemaVersion: 1,
  payloadSchema: {},
};

/**
 * The Domain Event written with every Medical Device Dependency change (#16): a
 * device added or ended, No Device recorded. The Person ID as the aggregate, how
 * many such facts the Person now has as the version, and nothing else: which
 * device is health data and never travels in an event (BEH-063).
 */
export const MEDICAL_DEVICE_DEPENDENCY_CHANGED = {
  eventType: 'registry.medical-device-dependency-changed',
  schemaVersion: 1,
  payloadSchema: {},
};

/**
 * The Domain Event written with every contact number change (#16): the Person
 * whose record holds the number as the aggregate, how many such facts their record
 * now has as the version, and nothing else: never the number (BEH-063).
 */
export const CONTACT_NUMBERS_CHANGED = {
  eventType: 'registry.contact-numbers-changed',
  schemaVersion: 1,
  payloadSchema: {},
};

/**
 * The Domain Event written when a Transfer is requested (#20): the Person ID as the
 * aggregate, how many Transfers were requested for them as the version, and nothing
 * else (BEH-063). The Primary Responsible Unit has not changed.
 */
export const TRANSFER_REQUESTED = {
  eventType: 'registry.transfer-requested',
  schemaVersion: 1,
  payloadSchema: {},
};

/**
 * The Domain Event written when a Transfer request is settled (#59): the request's ID as the
 * aggregate, version 1, for a request is settled once. Its payload is the outcome alone; never
 * who it is about, the units, the reason or why it was cancelled (BEH-063). An approval also
 * writes the change of Primary Responsible Unit.
 */
export const TRANSFER_REQUEST_RESOLVED = {
  eventType: 'registry.transfer-request-resolved',
  schemaVersion: 1,
  payloadSchema: { outcome: { kind: 'code', oneOf: TRANSFER_OUTCOMES } },
} as const;

/**
 * The Domain Event written when the office decides a Data Quality Review item (Spec #4,
 * Events; #55): the item's ID as the aggregate, version 1, for an item is decided once.
 * Its payload says which Module owns the item, its type and the outcome, so that the
 * owner can act on its side; never the reason or a value (BEH-063).
 */
export const DATA_QUALITY_ITEM_RESOLVED = {
  eventType: 'registry.data-quality-item-resolved',
  schemaVersion: 1,
  payloadSchema: {
    ownerModuleId: { kind: 'code', from: 'module-ids' },
    itemType: { kind: 'code', from: 'data-quality-item-types' },
    outcome: { kind: 'code', oneOf: ITEM_OUTCOMES },
  },
} as const;

/**
 * The Domain Event written when the office decides a pair of possible duplicates (#60): the
 * item's ID as the aggregate, version 1, for a pair is decided once. Its payload is the
 * outcome alone; never who the two Persons are, the reason or a value (BEH-063).
 */
export const POSSIBLE_DUPLICATE_RESOLVED = {
  eventType: 'registry.possible-duplicate-resolved',
  schemaVersion: 1,
  payloadSchema: { outcome: { kind: 'code', oneOf: ['not_same'] } },
} as const;

/**
 * The Domain Event written when an unconfirmed report of death is recorded (#21): the
 * Person ID as the aggregate, the Vital Status version it writes as the version, and
 * nothing else (BEH-063). Nothing about the Person has ended.
 */
export const DEATH_REPORTED = {
  eventType: 'registry.death-reported',
  schemaVersion: 1,
  payloadSchema: {},
};

/**
 * The Domain Event written when a death is confirmed (#21; ADR-0008): the Person ID as the
 * aggregate, the Vital Status version it writes as the version, and nothing else (BEH-063).
 * The Lifecycle Coordinator follows it with a command to every Module concerned (ADR-0013).
 */
export const DEATH_CONFIRMED = {
  eventType: 'registry.death-confirmed',
  schemaVersion: 1,
  payloadSchema: {},
};

/**
 * The Domain Event written when a mistaken record of death, or a report that proved untrue,
 * is corrected (#21; ADR-0008): the Person ID as the aggregate, the Vital Status version it
 * writes as the version, and nothing else (BEH-063). Nothing the death ended is restored by it.
 */
export const DEATH_CORRECTED = {
  eventType: 'registry.death-corrected',
  schemaVersion: 1,
  payloadSchema: {},
};

/**
 * The Domain Events written when a Residence or a Supporting Care Unit that a mistaken death
 * ended is restored (#21): the Person ID as the aggregate, the version that begins (how many
 * Supporting Care Units they have had, for the latter), and nothing else (BEH-063).
 */
export const RESIDENCE_RESTORED = {
  eventType: 'registry.residence-restored',
  schemaVersion: 1,
  payloadSchema: {},
};
export const SUPPORTING_CARE_UNIT_RESTORED = {
  eventType: 'registry.supporting-care-unit-restored',
  schemaVersion: 1,
  payloadSchema: {},
};

/**
 * The Domain Event written with every change of Registration Status after registration (#22;
 * ADR-0008): the Person ID as the aggregate, the status version it writes as the version, and the
 * new status as its only payload; never the reason (BEH-063). A Module ends the enrollments a
 * Person no longer Active had by the time it occurred, for it may be delivered after they
 * returned and were enrolled again (BEH-013); it reopens none when they are Active again.
 */
export const REGISTRATION_STATUS_CHANGED = {
  eventType: 'registry.registration-status-changed',
  schemaVersion: 1,
  payloadSchema: { registrationStatus: { kind: 'code', oneOf: REGISTRATION_STATUSES } },
} as const;

/**
 * The Domain Events written when a Residence or a Supporting Care Unit of a Person who moved out
 * ends, once someone confirmed it (#22): the Person ID as the aggregate, the Residence version
 * that ended or how many Supporting Care Units of theirs have, and nothing else (BEH-063).
 */
export const RESIDENCE_ENDED = {
  eventType: 'registry.residence-ended',
  schemaVersion: 1,
  payloadSchema: {},
};
export const SUPPORTING_CARE_UNIT_ENDED = {
  eventType: 'registry.supporting-care-unit-ended',
  schemaVersion: 1,
  payloadSchema: {},
};

/**
 * The Domain Event written when a temporary reason for being in the registry ends (#114): the
 * Person ID as the aggregate, how many of theirs have now ended as the version, and nothing
 * else (BEH-063). Whether it sent them to Registration Review is the registry's own matter.
 */
export const TEMPORARY_REASON_ENDED = {
  eventType: 'registry.temporary-reason-ended',
  schemaVersion: 1,
  payloadSchema: {},
};

/**
 * The Domain Event written when the registry decides a Module's request for a Vulnerability
 * Membership (#114; ADR-0002): the request's ID as the aggregate, version 1, for a request is
 * decided once. Its payload is the outcome alone; never who it is about or which group (BEH-063).
 */
export const MEMBERSHIP_REQUEST_DECIDED = {
  eventType: 'registry.membership-request-decided',
  schemaVersion: 1,
  payloadSchema: { outcome: { kind: 'code', oneOf: ['granted', 'declined'] } },
} as const;

/** Where the registry serves Data Disposition (#25). */
export const REGISTRY_DISPOSITIONS_PATH = '/dispositions';

/**
 * The Domain Event written when a Person's Data Disposition is approved, which starts it (#25;
 * ADR-0011): the Person ID as the aggregate, version 1, for a Person is disposed of once, and
 * nothing else (BEH-063). The Lifecycle Coordinator follows it with a command to every Module.
 */
export const DATA_DISPOSITION_STARTED = {
  eventType: 'registry.data-disposition-started',
  schemaVersion: 1,
  payloadSchema: {},
};

/** The Unassigned queue's own page, where a hazard Module's list leads to have a unit assigned (#30). */
export const UNASSIGNED_QUEUE_PATH = '/district-work?tab=unassigned';
