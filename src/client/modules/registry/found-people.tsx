import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { AgeText } from '@/components/shell/age-text';
import { DataQualityTag } from '@/components/shell/data-quality-tag';
import { smallLinkClass } from '@/components/shell/page-style';
import { linkClass } from '@/components/shell/form-controls';
import { REGISTRATION_STATUS_LABEL } from '@/lib/person-labels';
import type { FoundPerson } from './people-queries';
import { ResponsibleUnitText } from './responsible-unit-text';
import { VitalStatusText } from './vital-status-text';

/** Between two facts; a line that breaks here begins with the dot, so none ends with one. */
const THEN = ' ·\u00a0';

/**
 * Registered Persons who may be the one meant, each with what tells them from another of
 * the same name: age, house, village and status, for nobody is left out by status (#14).
 */
export function FoundPeople<Person extends FoundPerson>({
  people,
  showsUnit,
  inNewTab = false,
  dividers = 'divide-rule',
  action,
}: {
  people: readonly Person[];
  /** For whoever sees many units' people. */
  showsUnit: boolean;
  /** Beside a search or a form still to save, so that opening a Person loses neither. */
  inNewTab?: boolean;
  /** The hairline between two of them, where Ruled Line would not show on the ground. */
  dividers?: string;
  /** What can be done about one of them, under what is said of them. */
  action?: (person: Person) => ReactNode;
}) {
  return (
    <ul className={`divide-y ${dividers}`}>
      {people.map((person) => (
        <li key={person.handle} className="py-2 break-words tabular-nums">
          {inNewTab ? (
            <p className="font-semibold">{person.fullName}</p>
          ) : (
            <Link
              to={`/person#${person.handle}`}
              className={`${linkClass} inline-flex min-h-11 items-center sm:min-h-0`}
            >
              {person.fullName}
            </Link>
          )}
          <p className="text-sm text-mute">
            <AgeText age={person.age} />
            {THEN}
            {person.village ? (
              `${person.houseNumber} ${person.village.name} ม.${person.village.villageNumber}`
            ) : (
              <DataQualityTag>ไม่มีที่อยู่</DataQualityTag>
            )}
            {THEN}
            <span className="whitespace-nowrap">
              ทะเบียน: {REGISTRATION_STATUS_LABEL[person.registrationStatus]}
            </span>
            {person.vitalStatus !== 'alive' && (
              <>
                {THEN}
                <VitalStatusText status={person.vitalStatus} />
              </>
            )}
          </p>
          {showsUnit && (
            <p className="text-sm">
              <ResponsibleUnitText unit={person.responsibleUnit} />
            </p>
          )}
          {inNewTab && (
            <a
              href={`/person#${person.handle}`}
              target="_blank"
              rel="noopener"
              aria-label={`เปิดดู ${person.fullName} ในแท็บใหม่`}
              className={smallLinkClass}
            >
              เปิดดูในแท็บใหม่
            </a>
          )}
          {action?.(person)}
        </li>
      ))}
    </ul>
  );
}
