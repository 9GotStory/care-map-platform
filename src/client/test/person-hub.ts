/**
 * What the person page answers about itself as the hub (#20), for screen tests: every
 * section recorded, nothing waiting and no history. Synthetic Data only.
 */
const CONFIRMED = { at: '2026-12-13T03:00:00.000Z', by: 'สมศรี ทดสอบ' };

const recorded = (...parts: string[]) => ({
  parts: parts.map((part) => ({ part, state: 'recorded' })),
  confirmed: CONFIRMED,
});

export const HUB = {
  sections: {
    identity: recorded('name', 'sex', 'date_of_birth', 'national_id', 'contact_numbers'),
    residence: recorded('address', 'dwelling_location'),
    care_network: recorded('caregiver'),
    health: recorded('adl', 'medical_device_dependency'),
    memberships: recorded('memberships'),
    responsible_units: recorded('responsible_unit'),
  },
  openItems: [],
  canRequestTransfer: false,
  supportingUnits: { current: [], earlier: [] },
  residenceHistory: { earlier: [], corrections: [] },
  contactNumberHistory: [],
  primaryCaregiverHistory: [],
  noCaregiverHistory: [],
  noDeviceHistory: [],
};
