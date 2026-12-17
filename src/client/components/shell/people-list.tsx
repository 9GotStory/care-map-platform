import type { CaregiverRole } from '@shared/schemas/care-network';
import type { MedicalDevice } from '@shared/schemas/medical-device';
import { Fragment, type ReactNode, type Ref } from 'react';
import { Link } from 'react-router';
import { contactNumberText } from '@/lib/contact-number';
import { CAREGIVER_ROLE_LABEL, MEDICAL_DEVICE_LABEL } from '@/lib/person-labels';
import { wayBackState, type WayBack } from '@/lib/way-back';
import { AgeText, type AgeView } from './age-text';
import { NotRecorded } from './data-quality-tag';
import { focusRing } from './form-controls';
import { Pager } from './pager';

/**
 * The parts a hazard Module's list of people is built from (#28, #45): a table where its
 * columns fit, the same rows as cards on a phone or a tablet (DESIGN.md, Priority List and
 * Person Cards).
 */

type DeviceDependency =
  { state: 'not_recorded' | 'none' } | { state: 'recorded'; devices: MedicalDevice[] };

type ListedCaregiver =
  | { state: 'not_recorded' | 'no_caregiver' }
  | { state: 'recorded'; primary: { role: CaregiverRole; contactNumbers: string[] } | null };

export interface ListColumn {
  label: string;
  /** In place of the label, where the column can be sorted by. */
  heading?: ReactNode;
  sorted?: 'ascending' | 'descending';
}

export function PeopleTable({
  ref,
  label,
  columns,
  children,
}: {
  ref?: Ref<HTMLTableElement>;
  label: string;
  columns: readonly ListColumn[];
  /** The table's bodies. */
  children: ReactNode;
}) {
  return (
    <table
      ref={ref}
      tabIndex={-1}
      aria-label={label}
      className={`w-full scroll-mt-4 border-collapse tabular-nums max-lg:block lg:overflow-hidden lg:rounded-xl lg:border lg:border-line lg:bg-card ${focusRing}`}
    >
      <thead className="bg-soft max-lg:sr-only">
        <tr className="text-left text-label font-semibold text-mute">
          {columns.map((column) => (
            <th
              key={column.label}
              scope="col"
              aria-sort={column.sorted}
              // Its heading holds the label twice, of which each width shows one.
              aria-label={column.heading ? column.label : undefined}
              className="h-10 px-2 whitespace-nowrap first:pl-4 last:pr-3.5"
            >
              {column.heading ?? column.label}
            </th>
          ))}
        </tr>
      </thead>
      {children}
    </table>
  );
}

export const listBodyClass = 'max-lg:block max-lg:space-y-2.5';

export const listRowClass =
  'relative border-rule align-top hover:bg-row-hover max-lg:block max-lg:space-y-2 max-lg:rounded-xl max-lg:border max-lg:border-line max-lg:bg-card max-lg:px-3.5 max-lg:py-3 lg:border-t';

export const cellClass =
  'px-2 py-[9px] text-body first:pl-4 last:pr-3.5 max-lg:block max-lg:p-0 max-lg:text-body-phone max-lg:first:pl-0 max-lg:last:pr-0';

/** A cell whose column heading stands beside it on a phone, where the headings are out of sight. */
export function LabelledCell({ label, children }: { label: string; children: ReactNode }) {
  return (
    <td className={`${cellClass} max-lg:grid max-lg:grid-cols-[7.5rem_1fr] max-lg:gap-x-2`}>
      <span aria-hidden="true" className="text-sm leading-6 text-mute lg:hidden">
        {label}
      </span>
      <div className="min-w-0">{children}</div>
    </td>
  );
}

/** Whose row it is, with their age where no column of its own holds it: the link the whole row opens the person page by. */
export function PersonLink({
  person: { handle, fullName, age },
  wayBack,
}: {
  person: { handle: string; fullName: string; age?: AgeView };
  wayBack: WayBack;
}) {
  return (
    <p className="break-words">
      <Link
        to={`/person#${handle}`}
        state={wayBackState(wayBack)}
        className={`rounded-[4px] font-semibold text-ink after:absolute after:inset-0 after:rounded-xl hover:underline max-lg:text-title max-lg:font-bold ${focusRing}`}
      >
        {fullName}
      </Link>
      {age !== undefined && (
        <>
          {' '}
          <span className="text-sm whitespace-nowrap text-mute">
            <AgeText age={age} />
          </span>
        </>
      )}
    </p>
  );
}

/** The devices someone depends on; none is a fact, not recorded is a gap. */
export function Devices({ dependency }: { dependency: DeviceDependency }) {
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
export function CaregiverContact({ caregiver, of }: { caregiver: ListedCaregiver; of: string }) {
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
        <div>
          {contactNumbers.map((number) => (
            <CallLink key={number} number={number} whose={`ผู้ดูแลของ${of}`} />
          ))}
        </div>
      )}
    </>
  );
}

/** Above the row's own link, 44px to tap on a phone, and never so close that a slip dials another. */
export const CallLink = ({ number, whose }: { number: string; whose: string }) => (
  <a
    href={`tel:${number}`}
    aria-label={`${contactNumberText(number)} โทรหา${whose}`}
    className={`relative z-10 flex min-h-11 w-fit items-center rounded-[4px] font-semibold whitespace-nowrap text-flood tabular-nums underline underline-offset-4 lg:min-h-7 ${focusRing}`}
  >
    {contactNumberText(number)}
  </a>
);

const countFormat = new Intl.NumberFormat('th-TH');

/** Which of how many are shown, and the way to the others (Spec #2 story 31). */
export function ListPages({
  shown,
  page,
  pageSize,
  total,
  turning,
  turnTo,
}: {
  /** How many this page holds. */
  shown: number;
  page: number;
  pageSize: number;
  total: number;
  turning: boolean;
  turnTo: (page: number) => void;
}) {
  const before = (page - 1) * pageSize;
  const pages = Math.ceil(total / pageSize);
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-mute tabular-nums">
      <p>
        แสดง {countFormat.format(before + 1)}–{countFormat.format(before + shown)} จาก{' '}
        {countFormat.format(total)} คน
      </p>
      <Pager page={page} pages={pages} hasMore={page < pages} turning={turning} turnTo={turnTo} />
    </div>
  );
}
