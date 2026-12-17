import { AgeText } from '@/components/shell/age-text';
import { DataQualityTag, NotRecorded } from '@/components/shell/data-quality-tag';
import {
  cellClass,
  Devices,
  LabelledCell,
  listRowClass,
  PersonLink,
} from '@/components/shell/people-list';
import { ReviewFlags } from '@/components/shell/review-flags';
import type { WayBack } from '@/lib/way-back';
import { DEPENDENCY_LEVEL_LABEL, PEOPLE_COLUMNS } from './people-labels';
import type { ListedPerson } from './people-queries';
import { PossibleDuplicateTag } from './possible-duplicate-tag';
import { ResponsibleUnitText } from './responsible-unit-text';

/**
 * One Person on the people list (#1 stories 64 and 69): what it takes to see whose record needs
 * work, and each gap named as a gap. The whole row opens the person page.
 */
export function PeopleListRow({
  person,
  showsUnit,
  wayBack,
}: {
  person: ListedPerson;
  showsUnit: boolean;
  /** Where the person page leads back to. */
  wayBack: WayBack;
}) {
  const { handle, fullName, age } = person;
  return (
    <tr className={listRowClass}>
      <td className={cellClass}>
        <PersonLink person={{ handle, fullName }} wayBack={wayBack} />
        <p className="flex flex-wrap gap-1 pt-0.5 empty:hidden">
          {person.incomplete && <DataQualityTag>ข้อมูลไม่ครบ</DataQualityTag>}
          {person.reviewDue && <DataQualityTag>ถึงรอบทบทวน</DataQualityTag>}
          {person.possibleDuplicate && <PossibleDuplicateTag />}
          <ReviewFlags reviews={person.dataQualityReviews} />
        </p>
      </td>
      <LabelledCell label={PEOPLE_COLUMNS.age}>
        <span className="whitespace-nowrap">
          <AgeText age={age} />
        </span>
      </LabelledCell>
      <LabelledCell label={PEOPLE_COLUMNS.village}>
        <Place person={person} />
      </LabelledCell>
      <LabelledCell label={PEOPLE_COLUMNS.level}>
        <Level level={person.dependencyLevel} />
      </LabelledCell>
      <LabelledCell label={PEOPLE_COLUMNS.devices}>
        <div className="lg:min-w-36">
          <Devices dependency={person.medicalDeviceDependency} />
        </div>
      </LabelledCell>
      {showsUnit && (
        <LabelledCell label={PEOPLE_COLUMNS.unit}>
          <ResponsibleUnitText unit={person.responsibleUnit} />
        </LabelledCell>
      )}
    </tr>
  );
}

function Place({ person: { village, subdistrict, location } }: { person: ListedPerson }) {
  // Nowhere to live on record, as after a corrected death (#21): still listed.
  if (village === null) return <DataQualityTag>ยังไม่บันทึกที่อยู่</DataQualityTag>;
  return (
    <>
      <span className="text-pretty break-words">
        ม.{village.villageNumber} {village.name}
        {subdistrict && (
          <>
            {' '}
            {/* Thai has no spaces to break at, so the subdistrict is kept whole. */}
            <span className="inline-block">ต.{subdistrict.name}</span>
          </>
        )}
      </span>
      {/* The list works without the map: no location is marked, never dropped (#17). */}
      {location === 'none' && (
        <>
          {' '}
          <DataQualityTag>ไม่มีพิกัด</DataQualityTag>
        </>
      )}
    </>
  );
}

/** The level, or which of the two ways there is none (GLOSSARY: Not Assessed, Assessment Unknown). */
function Level({ level }: { level: ListedPerson['dependencyLevel'] }) {
  switch (level.state) {
    case 'assessed':
      return <b className="font-semibold">{DEPENDENCY_LEVEL_LABEL[level.level]}</b>;
    case 'not_assessed':
      return <NotRecorded>ยังไม่ได้ประเมิน ADL</NotRecorded>;
    case 'unknown':
      return <NotRecorded>ไม่ทราบผลประเมิน ADL</NotRecorded>;
  }
}
