/**
 * What the person page answers about itself as the hub (#20), for screen tests, as it
 * stands right after the minimum registration: no contact number, location, Caregiver or
 * device yet, nothing waiting and no history. Synthetic Data only.
 */
const CONFIRMED = { at: '2026-12-13T03:00:00.000Z', by: 'สมศรี ทดสอบ' };

const recorded = (part: string) => ({ part, state: 'recorded' });
const notRecorded = (part: string) => ({ part, state: 'not_recorded' });

export const HUB = {
  nameParts: null,
  sections: {
    identity: {
      parts: [
        ...['name', 'sex', 'date_of_birth', 'national_id'].map(recorded),
        notRecorded('contact_numbers'),
      ],
      confirmed: CONFIRMED,
    },
    residence: {
      parts: [recorded('address'), notRecorded('dwelling_location')],
      confirmed: CONFIRMED,
    },
    care_network: { parts: [notRecorded('caregiver')], confirmed: null },
    health: {
      parts: [recorded('adl'), notRecorded('medical_device_dependency')],
      confirmed: CONFIRMED,
    },
    memberships: { parts: [recorded('memberships')], confirmed: CONFIRMED },
    responsible_units: { parts: [recorded('responsible_unit')], confirmed: CONFIRMED },
  },
  openItems: [],
  canRequestTransfer: false,
  canTransfer: false,
  supportingUnits: { current: [], earlier: [] },
  residenceHistory: { earlier: [], corrections: [] },
  contactNumberHistory: [],
  primaryCaregiverHistory: [],
  noCaregiverHistory: [],
  noDeviceHistory: [],
  registrationStatusRecord: null,
  earlierRegistrationStatuses: [],
  movedOut: null,
  statusChangesOffered: ['moved_out'],
  temporaryReasonStands: false,
  vitalStatusRecord: null,
  canCorrectDeath: false,
  deathCorrection: null,
  endingEnrollments: [],
};
