import { createContext, useContext } from 'react';
import { PERSON_DECEASED, PERSON_NOT_ACTIVE } from './people-labels';
import type { PersonView } from './people-queries';

/**
 * What the person page may still ask for and offer: everything, for someone Active; nothing
 * that would place them in the registry, for someone who is not (#22); nothing at all, for a
 * Deceased Person (#21), whose record is kept and not added to.
 */
export type RecordState = 'open' | 'not_active' | 'closed';

export const recordStateOf = ({
  vitalStatus,
  registrationStatus,
}: Pick<PersonView, 'vitalStatus' | 'registrationStatus'>): RecordState => {
  if (vitalStatus === 'deceased') return 'closed';
  return registrationStatus === 'active' ? 'open' : 'not_active';
};

/**
 * Why a form that only an Active registration allows does not open (#21, #22); null where it may.
 */
export const whyClosed = (person: PersonView): string | null =>
  ({ open: null, not_active: PERSON_NOT_ACTIVE, closed: PERSON_DECEASED })[recordStateOf(person)];

/** The page says it once; whatever offers or asks for something more asks here. */
export const RecordStateContext = createContext<RecordState>('open');

export const useRecordState = () => useContext(RecordStateContext);

/** Whether nothing more is recorded at all. */
export const useRecordClosed = () => useRecordState() === 'closed';

/** Whether what is not recorded is no gap to fill: it ended, or nobody has to add it. */
export const useNothingMissing = () => useRecordState() !== 'open';
