import type { PersonSection, RegistrySection } from '@shared/schemas/person';

/** The heading of a registry section of the person page, which a link on the page leads to (#112). */
export const sectionHeadingId = (name: RegistrySection) => `section-${name}`;

/** The section of the page where each thing still to complete is filled in. */
export const SECTION_OF_ITEM: Record<PersonSection, RegistrySection> = {
  date_of_birth: 'identity',
  national_id: 'identity',
  dwelling_location: 'residence',
  caregiver: 'care_network',
  adl: 'health',
  medical_device_dependency: 'health',
  responsible_unit: 'responsible_units',
};
