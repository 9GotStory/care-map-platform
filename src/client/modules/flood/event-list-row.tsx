import { useEffect, useRef } from 'react';
import type { PriorityGap, PriorityLevel } from '@shared/schemas/evacuation-priority';
import { DataQualityTag, NotRecorded } from '@/components/shell/data-quality-tag';
import { LocationText } from '@/components/shell/location-text';
import {
  CaregiverContact,
  cellClass,
  Devices,
  LabelledCell,
  listRowClass,
  PersonLink,
} from '@/components/shell/people-list';
import { ReviewFlags } from '@/components/shell/review-flags';
import { LIST_COLUMNS, NO_UNIT } from './flood-labels';
import type { WayBack } from '@/lib/way-back';
import type { ListedPerson } from './flood-queries';
import { StatusStamp } from './status-stamp';
import { savedStatusClass } from './status-style';

const PRIORITY_GAP: Record<PriorityGap, string> = {
  no_criteria: 'ยังไม่มีเกณฑ์',
  devices_not_recorded: 'อุปกรณ์ยังไม่บันทึก',
  adl_not_assessed: 'ยังไม่ประเมิน ADL',
  caregiver_not_recorded: 'ผู้ดูแลยังไม่บันทึก',
};

const PRIORITY_WORD: Record<PriorityLevel, string> = { high: 'สูง', mid: 'กลาง', low: 'ต่ำ' };

/** What every row of one list is shown with. */
export interface RowContext {
  showsUnit: boolean;
  /** Where the person page leads back to. */
  wayBack: WayBack;
  /** When the list was read. */
  readAt: string;
  /** The stamp was pressed: their status is to be recorded. */
  onUpdate: (person: ListedPerson) => void;
}

/**
 * One person on a Flood Event's list: what is needed to act, and each gap named as a gap
 * (Spec #2 stories 19–25). The whole row opens the person page; a number is called in place.
 */
export function EventListRow({
  person,
  saved,
  showsUnit,
  wayBack,
  readAt,
  onUpdate,
}: RowContext & {
  person: ListedPerson;
  /** What the save just made of their status did. */
  saved: string | undefined;
}) {
  return (
    <tr className={listRowClass}>
      <td className={cellClass}>
        <NameAndPlace person={person} showsUnit={showsUnit} wayBack={wayBack} />
      </td>
      <LabelledCell label={LIST_COLUMNS.priority}>
        <PriorityText priority={person.priority} />
      </LabelledCell>
      <LabelledCell label={LIST_COLUMNS.devices}>
        <Devices dependency={person.medicalDeviceDependency} />
      </LabelledCell>
      <LabelledCell label={LIST_COLUMNS.caregiver}>
        <CaregiverContact caregiver={person.caregiver} of={person.fullName} />
      </LabelledCell>
      <LabelledCell label={LIST_COLUMNS.plan}>
        {/* No Evacuation Plan can be recorded yet (#40). */}
        <NotRecorded>จุดอพยพยังไม่บันทึก</NotRecorded>
      </LabelledCell>
      <td className={cellClass}>
        <StatusStamp person={person} readAt={readAt} onPress={() => onUpdate(person)} />
        {saved && <SavedStatusNotice>{saved}</SavedStatusNotice>}
      </td>
    </tr>
  );
}

/** A calculated priority by its word; its Priority Mark and any override come with #31's screens. */
function PriorityText({ priority }: { priority: ListedPerson['priority'] }) {
  if (priority.state === 'calculated') return <span>{PRIORITY_WORD[priority.level]}</span>;
  return (
    <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
      {/* No bars and no word: what cannot be worked out is never drawn as low (DESIGN.md, Priority Mark). */}
      <DataQualityTag>ยังคำนวณไม่ได้</DataQualityTag>{' '}
      {priority.reasons.map((reason) => (
        <span key={reason} className="text-sm whitespace-nowrap">
          <NotRecorded>{PRIORITY_GAP[reason]}</NotRecorded>
        </span>
      ))}
    </span>
  );
}

/** What the save did, beside the stamp it changed. The keyboard is on the stamp, so this only comes into view. */
function SavedStatusNotice({ children }: { children: string }) {
  const notice = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    notice.current?.scrollIntoView({ block: 'nearest' });
  }, [children]);
  return (
    <p ref={notice} className={`mt-1.5 scroll-my-4 sm:w-[188px] ${savedStatusClass}`}>
      {children}
    </p>
  );
}

function NameAndPlace({
  person,
  showsUnit,
  wayBack,
}: {
  person: ListedPerson;
  showsUnit: boolean;
  wayBack: WayBack;
}) {
  const { village, location } = person;
  return (
    <div className="space-y-0.5">
      <PersonLink person={person} wayBack={wayBack} />
      <p className="text-sm text-pretty break-words text-mute">
        {person.houseNumber} ม.{village.villageNumber} {village.name} ต.{person.subdistrictName}
      </p>
      {location.state !== 'none' && (
        // Text only: the system sends a position nowhere, not even to a map (Spec #2 story 25).
        <p className="flex flex-wrap items-center gap-x-2 text-sm text-mute">
          {/* Above the row's own link, so it can be selected and copied. */}
          <span className="relative z-10 whitespace-nowrap select-text">
            {location.latitude.toFixed(5)}, {location.longitude.toFixed(5)}
          </span>{' '}
          <LocationText
            location={{
              state: location.state,
              accuracyMeters: location.state === 'verified' ? location.accuracyMeters : null,
            }}
          />
        </p>
      )}
      {showsUnit && person.responsibleUnit.kind === 'unit' && (
        <p className="text-sm break-words text-mute">{person.responsibleUnit.name}</p>
      )}
      <p className="flex flex-wrap gap-1 pt-0.5">
        {person.responsibleUnit.kind === 'unassigned' && <DataQualityTag>{NO_UNIT}</DataQualityTag>}
        {person.dwellingAssessment === 'not_assessed' && (
          <DataQualityTag>บ้านยังไม่ประเมิน</DataQualityTag>
        )}
        {location.state === 'none' && (
          <LocationText location={{ state: 'none', accuracyMeters: null }} />
        )}
        <ReviewFlags reviews={person.dataQualityReviews} />
      </p>
    </div>
  );
}
