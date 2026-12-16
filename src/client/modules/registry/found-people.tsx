import { Link } from 'react-router';
import { AgeText } from '@/components/shell/age-text';
import { DataQualityTag } from '@/components/shell/data-quality-tag';
import { smallLinkClass } from '@/components/shell/page-style';
import { linkClass } from '@/components/shell/form-controls';
import { REGISTRATION_STATUS_LABEL, VITAL_STATUS_LABEL } from './people-labels';
import type { FoundPerson } from './people-queries';
import { ResponsibleUnitText } from './responsible-unit-text';

/**
 * Registered Persons who may be the one meant, each with what tells them from another of
 * the same name: age, house, village and status, for nobody is left out by status (#14).
 */
export function FoundPeople({
  people,
  showsUnit,
  inNewTab = false,
}: {
  people: readonly FoundPerson[];
  /** For whoever sees many units' people. */
  showsUnit: boolean;
  /** Beside a form still to save, so that opening a Person never loses what was typed. */
  inNewTab?: boolean;
}) {
  return (
    <ul className="divide-y divide-rule">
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
            {' · '}
            {person.village ? (
              `${person.houseNumber} ม.${person.village.villageNumber} ${person.village.name}`
            ) : (
              <DataQualityTag>ไม่มีที่อยู่</DataQualityTag>
            )}
            {' · '}
            <span className="whitespace-nowrap">
              ทะเบียน: {REGISTRATION_STATUS_LABEL[person.registrationStatus]}
            </span>
            {person.vitalStatus !== 'alive' && (
              <>
                {' · '}
                {person.vitalStatus === 'unknown' ? (
                  <DataQualityTag>ไม่ทราบสถานะการมีชีวิต</DataQualityTag>
                ) : (
                  <span className="whitespace-nowrap">
                    {VITAL_STATUS_LABEL[person.vitalStatus]}
                  </span>
                )}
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
        </li>
      ))}
    </ul>
  );
}
