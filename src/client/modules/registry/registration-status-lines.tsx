import { Link } from 'react-router';
import { History, HistoryEntry } from '@/components/shell/history';
import { smallLinkClass } from '@/components/shell/page-style';
import { thaiDate } from '@/lib/thai-date';
import { REGISTRATION_STATUS_LABEL } from '@/lib/person-labels';
import type { PersonView } from './people-queries';
import { stampText } from './stamp-text';
import { STATUS_OPERATION_LABEL } from './status-labels';

type StatusRecord = PersonView['earlierRegistrationStatuses'][number];

/**
 * The Registration Status at the head of the person page: since when, why and by whom once
 * someone changed it, what stood before, and the changes this reader may make (#22).
 */
export function RegistrationStatusLines({
  handle,
  person,
}: {
  handle: string;
  person: PersonView;
}) {
  const { registrationStatus, registrationStatusRecord: record } = person;
  const earlier = person.earlierRegistrationStatuses;
  return (
    <div className="space-y-0.5">
      <p className="flex flex-wrap items-center gap-x-3 tabular-nums">
        <span>
          สถานะการขึ้นทะเบียน:{' '}
          {registrationStatus === 'active' ? (
            REGISTRATION_STATUS_LABEL.active
          ) : (
            <strong className="font-bold">{REGISTRATION_STATUS_LABEL[registrationStatus]}</strong>
          )}
          {record && sinceText(record)}
        </span>
        <StatusChanges handle={handle} offered={person.statusChangesOffered} />
      </p>
      {record && (
        <>
          <p className="text-sm text-pretty break-words tabular-nums">{whyText(record)}</p>
          <p className="text-sm text-mute tabular-nums">บันทึก {stampText(record.recorded)}</p>
        </>
      )}
      <History label="ประวัติสถานะการขึ้นทะเบียน" count={earlier.length}>
        {earlier.map((entry, index) => (
          <HistoryEntry
            key={index}
            what={`${REGISTRATION_STATUS_LABEL[entry.status]}${sinceText(entry)}`}
            when={`· ${entry.operation ? whyText(entry) : 'ลงทะเบียน'} · บันทึก ${stampText(entry.recorded)}`}
          />
        ))}
      </History>
    </div>
  );
}

/** The status a form is about to change, with since when and why, for a page that asks for a day. */
export function CurrentStatus({
  person: { registrationStatus, registrationStatusRecord: record },
}: {
  person: PersonView;
}) {
  return (
    <p className="text-sm text-pretty break-words tabular-nums">
      สถานะตอนนี้: {REGISTRATION_STATUS_LABEL[registrationStatus]}
      {record && `${sinceText(record)} · ${whyText(record)}`}
    </p>
  );
}

/** The day a status took effect; a reversal's day is when it was given back, never when it began. */
const sinceText = ({ operation, effectiveOn }: StatusRecord) =>
  operation === 'error_reversal' ? '' : ` ตั้งแต่ ${thaiDate(effectiveOn)}`;

/** Why it changed, after what was done where the status alone does not say it. */
function whyText({ operation, effectiveOn, reason }: StatusRecord): string {
  const done = operation && STATUS_OPERATION_LABEL[operation];
  return [
    done && (operation === 'error_reversal' ? `${done} ${thaiDate(effectiveOn)}` : done),
    `เหตุผล: ${reason ?? 'ไม่ได้บันทึก'}`,
  ]
    .filter(Boolean)
    .join(' · ');
}

/** The one way to each change the reader may make; the page it opens asks what happened. */
function StatusChanges({
  handle,
  offered,
}: {
  handle: string;
  offered: PersonView['statusChangesOffered'];
}) {
  const link = (path: string, label: string) => (
    <Link to={`/person/${path}#${handle}`} className={smallLinkClass}>
      {label}
    </Link>
  );
  return (
    <>
      {offered.includes('moved_out') && link('registration-status', 'เปลี่ยนสถานะ…')}
      {offered.includes('return_to_active') && link('return-to-active', 'กลับเข้าทะเบียน…')}
      {/* Where that page has only this change to make, the link names it. */}
      {offered.includes('registered_in_error') &&
        !offered.includes('moved_out') &&
        link('registration-status', 'ทำเครื่องหมายว่าขึ้นทะเบียนผิดพลาด…')}
      {offered.includes('error_reversal') && link('error-reversal', 'ยกเลิกการทำเครื่องหมายผิดพลาด…')}
    </>
  );
}
