import { useEffect, useRef } from 'react';
import { DataQualityTag, NotRecorded } from '@/components/shell/data-quality-tag';
import {
  CallLink,
  CaregiverContact,
  cellClass,
  Devices,
  LabelledCell,
  listRowClass,
  PersonLink,
} from '@/components/shell/people-list';
import { LocationText } from '@/components/shell/location-text';
import { ReviewFlags } from '@/components/shell/review-flags';
import { selectedRowClass } from '@/components/shell/selection-mark';
import { ShowOnMapButton } from '@/features/map/show-on-map-button';
import { useRevealedRow, type Reveal } from '@/features/map/use-map-selection';
import { useOrganizationText } from '@/features/session/district-health-office';
import { effectiveText } from '@/lib/recorded-by';
import { cn } from '@/lib/utils';
import type { WayBack } from '@/lib/way-back';
import { howText, LIST_COLUMNS, NO_UNIT } from './follow-up-labels';
import type { FollowedPerson } from './follow-up-queries';
import { FollowUpStamp } from './follow-up-stamp';
import { savedClass } from './pm25-style';

/** What every row of one list is shown with. */
export interface RowContext {
  showsUnit: boolean;
  /** Where the person page leads back to. */
  wayBack: WayBack;
  /** When the list was read: a follow-up from another day says which. */
  readAt: string;
  /** Opens the panel that records a follow-up of this person. */
  onRecord: (person: FollowedPerson) => void;
  /** They were chosen to be shown on the map, or let go. */
  onSelect: (person: FollowedPerson, button: HTMLElement) => void;
  /** They are in view, as asked. */
  onRevealed: () => void;
}

/**
 * One Person on an episode's follow-up list: what it takes to judge whom to contact next, and
 * each gap named as a gap (Spec #3 stories 32–35). The whole row opens the person page.
 */
export function FollowUpRow({
  person,
  showsUnit,
  wayBack,
  readAt,
  onRecord,
  onSelect,
  onRevealed,
  selected,
  reveal,
  saved,
}: RowContext & {
  person: FollowedPerson;
  /** Chosen, here or on the map. */
  selected: boolean;
  /** Chosen on the map, their row comes into view. */
  reveal: Reveal | undefined;
  /** What the last save from this list did, said beside the stamp it changed. */
  saved: string | undefined;
}) {
  const { fullName, contactNumbers, followUp } = person;
  const row = useRevealedRow(reveal, onRevealed);
  return (
    <tr
      ref={row}
      aria-current={selected || undefined}
      className={cn(listRowClass, 'scroll-my-4', selected && selectedRowClass)}
    >
      <td className={cellClass}>
        <NameAndPlace
          person={person}
          showsUnit={showsUnit}
          wayBack={wayBack}
          selected={selected}
          onSelect={onSelect}
        />
      </td>
      <LabelledCell label={LIST_COLUMNS.devices}>
        <Devices dependency={person.medicalDeviceDependency} />
      </LabelledCell>
      <LabelledCell label={LIST_COLUMNS.contact}>
        {/* Whose number it is stands before it, so that two people to call take two lines. */}
        <div className="max-lg:space-y-1">
          <div className={contactClass}>
            เจ้าตัว{' '}
            {contactNumbers.length === 0 ? (
              <NotRecorded>เบอร์ยังไม่บันทึก</NotRecorded>
            ) : (
              <div>
                {contactNumbers.map((number) => (
                  <CallLink key={number} number={number} whose={fullName} />
                ))}
              </div>
            )}
          </div>{' '}
          <div className={contactClass}>
            <CaregiverContact caregiver={person.caregiver} of={fullName} />
          </div>
        </div>
      </LabelledCell>
      <LabelledCell label={LIST_COLUMNS.last}>
        <LastFollowUp last={followUp.last} readAt={readAt} />
      </LabelledCell>
      <td className={cellClass}>
        <FollowUpStamp state={followUp.state} of={fullName} onPress={() => onRecord(person)} />
        {saved && <SavedUnderStamp>{saved}</SavedUnderStamp>}
      </td>
    </tr>
  );
}

const contactClass =
  'flex flex-wrap items-baseline gap-x-2 lg:min-h-7 lg:flex-nowrap lg:whitespace-nowrap';

/** When, by whom, how and with what result: what dates the stamp beside it. */
function LastFollowUp({
  last,
  readAt,
}: {
  last: FollowedPerson['followUp']['last'];
  readAt: string;
}) {
  const organizationText = useOrganizationText();
  // Nothing recorded is where every episode starts, not a gap in the data.
  if (last === null) return <span className="text-mute italic">ยังไม่มีบันทึก</span>;
  const { recorded } = last;
  return (
    <>
      <span className="block font-semibold whitespace-nowrap">{howText(last)}</span>{' '}
      <span className="block text-sm text-mute">
        {effectiveText(recorded.effectiveAt, Date.parse(readAt))}
      </span>{' '}
      <span className="block text-sm break-words text-mute">
        {organizationText(recorded.organization)}
      </span>
    </>
  );
}

function NameAndPlace({
  person,
  showsUnit,
  wayBack,
  selected,
  onSelect,
}: Pick<RowContext, 'showsUnit' | 'wayBack' | 'onSelect'> & {
  person: FollowedPerson;
  selected: boolean;
}) {
  const { residence, responsibleUnit } = person;
  return (
    <div className="space-y-0.5">
      <PersonLink person={person} wayBack={wayBack} />
      {residence && (
        <p className="text-sm text-pretty break-words text-mute">
          ม.{residence.village.villageNumber} {residence.village.name} ต.{residence.subdistrictName}
        </p>
      )}
      {showsUnit && responsibleUnit.kind === 'unit' && (
        <p className="text-sm break-words text-mute">{responsibleUnit.name}</p>
      )}
      {residence && residence.locationState !== 'none' && (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 pt-1">
          <ShowOnMapButton
            of={person.fullName}
            selected={selected}
            onPress={(button) => onSelect(person, button)}
          />
          {/* A position that is confirmed goes without saying. */}
          {residence.locationState === 'unverified' && <Location state="unverified" />}
        </div>
      )}
      <p className="flex flex-wrap gap-1 pt-0.5 empty:hidden">
        {residence === null && <DataQualityTag>ที่อยู่หลักยังไม่บันทึก</DataQualityTag>}
        {residence?.locationState === 'none' && <Location state="none" />}
        {responsibleUnit.kind === 'unassigned' && <DataQualityTag>{NO_UNIT}</DataQualityTag>}
        <ReviewFlags reviews={person.dataQualityReviews} />
      </p>
    </div>
  );
}

/** What is missing of where someone lives: never the position itself, which only the map holds. */
const Location = ({ state }: { state: 'unverified' | 'none' }) => (
  <LocationText location={{ state, accuracyMeters: null }} />
);

/** What the save did, beside the stamp it changed. The keyboard is on the stamp, so this only comes into view. */
function SavedUnderStamp({ children }: { children: string }) {
  const notice = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    notice.current?.scrollIntoView({ block: 'nearest' });
  }, [children]);
  return (
    <p ref={notice} className={`mt-1.5 scroll-my-4 sm:w-[188px] ${savedClass}`}>
      {children}
    </p>
  );
}
