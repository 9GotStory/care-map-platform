import { Fragment, useEffect, useRef, type ReactNode } from 'react';
import { Link } from 'react-router';
import { AgeText } from '@/components/shell/age-text';
import { DataQualityTag, NotRecorded } from '@/components/shell/data-quality-tag';
import { focusRing } from '@/components/shell/form-controls';
import { LocationText } from '@/components/shell/location-text';
import { ReviewFlags } from '@/components/shell/review-flags';
import { contactNumberText } from '@/lib/contact-number';
import { CAREGIVER_ROLE_LABEL, MEDICAL_DEVICE_LABEL } from '@/lib/person-labels';
import { LIST_COLUMNS } from './flood-labels';
import { wayBackState, type WayBack } from '@/lib/way-back';
import type { ListedPerson } from './flood-queries';
import { StatusStamp } from './status-stamp';
import { savedStatusClass } from './status-style';

const PRIORITY_GAP: Record<ListedPerson['priority']['reasons'][number], string> = {
  no_criteria: 'ยังไม่มีเกณฑ์',
};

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
    <tr className="relative border-rule align-top hover:bg-row-hover max-lg:block max-lg:space-y-2 max-lg:rounded-xl max-lg:border max-lg:border-line max-lg:bg-card max-lg:px-3.5 max-lg:py-3 lg:border-t">
      <td className={cellClass}>
        <NameAndPlace person={person} showsUnit={showsUnit} wayBack={wayBack} />
      </td>
      <LabelledCell label={LIST_COLUMNS.priority}>
        <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
          {/* No bars and no word: what cannot be worked out is never drawn as low (DESIGN.md, Priority Mark). */}
          <DataQualityTag>ยังคำนวณไม่ได้</DataQualityTag>{' '}
          {person.priority.reasons.map((reason) => (
            <span key={reason} className="text-sm whitespace-nowrap">
              <NotRecorded>{PRIORITY_GAP[reason]}</NotRecorded>
            </span>
          ))}
        </span>
      </LabelledCell>
      <LabelledCell label={LIST_COLUMNS.devices}>
        <Devices dependency={person.medicalDeviceDependency} />
      </LabelledCell>
      <LabelledCell label={LIST_COLUMNS.caregiver}>
        <Caregiver caregiver={person.caregiver} of={person.fullName} />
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

const cellClass =
  'px-2 py-[9px] text-body first:pl-4 last:pr-3.5 max-lg:block max-lg:p-0 max-lg:text-body-phone max-lg:first:pl-0 max-lg:last:pr-0';

/** A cell whose column heading stands beside it on a phone, where the headings are out of sight. */
function LabelledCell({ label, children }: { label: string; children: ReactNode }) {
  return (
    <td className={`${cellClass} max-lg:grid max-lg:grid-cols-[7.5rem_1fr] max-lg:gap-x-2`}>
      <span aria-hidden="true" className="text-sm leading-6 text-mute lg:hidden">
        {label}
      </span>
      <div className="min-w-0">{children}</div>
    </td>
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
      <p className="break-words">
        <Link
          to={`/person#${person.handle}`}
          state={wayBackState(wayBack)}
          className={`rounded-[4px] font-semibold text-ink after:absolute after:inset-0 after:rounded-xl hover:underline max-lg:text-title max-lg:font-bold ${focusRing}`}
        >
          {person.fullName}
        </Link>{' '}
        <span className="text-sm whitespace-nowrap text-mute">
          <AgeText age={person.age} />
        </span>
      </p>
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
        {person.responsibleUnit.kind === 'unassigned' && (
          <DataQualityTag>ไม่มีหน่วยรับผิดชอบ</DataQualityTag>
        )}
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

function Devices({ dependency }: { dependency: ListedPerson['medicalDeviceDependency'] }) {
  switch (dependency.state) {
    case 'not_recorded':
      return <NotRecorded>อุปกรณ์ยังไม่บันทึก</NotRecorded>;
    case 'none':
      return <>ไม่พึ่งพาอุปกรณ์</>;
    case 'recorded':
      return (
        <b className="font-semibold">
          {dependency.devices.map((device, index) => (
            // Thai has no spaces to break at, so a device's name is kept whole.
            <Fragment key={device}>
              {index > 0 && ' '}
              <span className="inline-block">
                {MEDICAL_DEVICE_LABEL[device]}
                {index < dependency.devices.length - 1 && ','}
              </span>
            </Fragment>
          ))}
        </b>
      );
  }
}

/** Who to call. No Caregiver is a fact, in plain ink; everything not recorded is in violet (story 21). */
function Caregiver({ caregiver, of }: { caregiver: ListedPerson['caregiver']; of: string }) {
  if (caregiver.state !== 'recorded') {
    return caregiver.state === 'no_caregiver' ? (
      <b className="font-semibold">ไม่มีผู้ดูแล</b>
    ) : (
      <NotRecorded>ผู้ดูแลยังไม่บันทึก</NotRecorded>
    );
  }
  if (!caregiver.primary) {
    return (
      <>
        มีผู้ดูแล{' '}
        <span className="block">
          <NotRecorded>ยังไม่ตั้งผู้ดูแลหลัก</NotRecorded>
        </span>
      </>
    );
  }
  const { role, contactNumbers } = caregiver.primary;
  return (
    <>
      {CAREGIVER_ROLE_LABEL[role]}{' '}
      {contactNumbers.length === 0 ? (
        <span className="block">
          <NotRecorded>เบอร์ยังไม่บันทึก</NotRecorded>
        </span>
      ) : (
        contactNumbers.map((number) => (
          // Above the row's own link, 44px to tap on a phone, and never so close that a slip dials another.
          <a
            key={number}
            href={`tel:${number}`}
            aria-label={`${contactNumberText(number)} โทรหาผู้ดูแลของ${of}`}
            className={`relative z-10 flex w-fit items-center rounded-[4px] font-semibold whitespace-nowrap text-flood tabular-nums underline underline-offset-4 min-h-11 lg:min-h-7 ${focusRing}`}
          >
            {contactNumberText(number)}
          </a>
        ))
      )}
    </>
  );
}
