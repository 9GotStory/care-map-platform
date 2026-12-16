import type { ReactNode } from 'react';
import { contactNumberText } from '@/lib/contact-number';
import type { PersonView } from './people-queries';

/** What is said under a fact, about it. */
export const Quiet = ({ children }: { children: ReactNode }) => (
  <span className="block text-sm text-mute">{children}</span>
);
/** Not counted towards completeness: a plain statement of what is recorded, never violet. */
export const NothingRecorded = () => <span className="text-sm text-mute">ไม่มีที่บันทึกไว้</span>;

type Member = PersonView['caregivers'][number] | PersonView['healthVolunteers'][number];

/** The numbers of a Care Network member, for a reader who may see them. */
export const NumbersOf = ({ contactNumbers }: Pick<Member, 'contactNumbers'>) =>
  contactNumbers !== null &&
  contactNumbers.length > 0 && (
    <Quiet>โทร {contactNumbers.map(({ number }) => contactNumberText(number)).join(', ')}</Quiet>
  );
