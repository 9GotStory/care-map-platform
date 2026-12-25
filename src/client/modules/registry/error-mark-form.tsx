import { useQuery } from '@tanstack/react-query';
import { useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router';
import { focusField } from '@/components/shell/focus-field';
import {
  irreversibleButtonClass,
  registryPrimaryButtonClass,
} from '@/components/shell/form-controls';
import { PageReadState } from '@/components/shell/page-read-state';
import { smallLinkClass } from '@/components/shell/page-style';
import { SaveButton } from '@/components/shell/save-button';
import { SaveFailure } from '@/components/shell/save-failure';
import { NOT_ENTERED } from '@/lib/date-draft';
import { usePageRead } from '@/lib/use-page-read';
import { REGISTRATION_STATUS_LABEL } from '@/lib/person-labels';
import { FactRows } from './facts-list';
import {
  errorConsequencesQueryOptions,
  markRegisteredInError,
  reverseRegisteredInError,
  type ErrorConsequences,
} from './people-queries';
import { ReasonField } from './reason-field';
import { STATUS_REFUSAL } from './status-labels';
import { LOOK_AT_STATUS, StatusFormActions } from './status-page';
import { useStatusSave } from './use-status-save';

const REASON_ID = 'error-mark-reason';

/**
 * Marking a record Registered in Error, or reversing that, by a Registry Steward (#22; #1 story
 * 117): what it does is told first, and only what was told can be confirmed.
 */
export function ErrorMarkForm({
  handle,
  reversal,
  deceased,
}: {
  handle: string;
  reversal: boolean;
  deceased: boolean;
}) {
  const [reason, setReason] = useState('');
  const [tried, setTried] = useState(false);
  const consequences = useQuery(errorConsequencesQueryOptions(handle, reversal));
  const read = usePageRead(consequences);
  const shown = read.status === 'ready' ? consequences.data : undefined;
  const { failure, ...saving } = useStatusSave(handle, {
    save: (input: { reason: string; seen: string }) =>
      reversal ? reverseRegisteredInError(handle, input) : markRegisteredInError(handle, input),
    saved: { kind: reversal ? 'errorReversed' : 'markedInError' },
    // What it would do is shown as it is now before anyone confirms again.
    onRefused: (code) => code === 'CONSEQUENCES_CHANGED' && consequences.refetch(),
  });
  const missing = reason.trim() === '';
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    saving.reset();
    setTried(true);
    if (missing) focusField(REASON_ID);
    else if (shown) saving.mutate({ reason: reason.trim(), seen: shown.seen });
  };
  return (
    <form noValidate onSubmit={onSubmit} className="space-y-5">
      {shown ? (
        <Consequences
          consequences={shown.consequences}
          reversal={reversal}
          // A death keeps them off the lists, whatever the Registration Status.
          rejoinsLists={shown.consequences.to === 'active' && !deceased}
        />
      ) : (
        <PageReadState read={read} title="โหลดผลที่จะเกิดไม่สำเร็จ" refusals={STATUS_REFUSAL} />
      )}
      <ReasonField
        id={REASON_ID}
        value={reason}
        error={tried && missing ? NOT_ENTERED : undefined}
        onChange={setReason}
      />
      {failure && (
        <SaveFailure failure={failure} reasons={STATUS_REFUSAL} whenUnsure={LOOK_AT_STATUS} />
      )}
      {/* Nothing can be confirmed before what it does is on the page. */}
      {reversal ? (
        <StatusFormActions handle={handle} exit="กลับหน้าบุคคล">
          {shown && (
            <SaveButton
              label="ยกเลิกการทำเครื่องหมาย"
              saving={saving.isPending}
              className={`${registryPrimaryButtonClass} max-sm:w-full`}
            />
          )}
        </StatusFormActions>
      ) : (
        <div className="flex flex-wrap items-center gap-4 max-sm:flex-col max-sm:items-stretch">
          <Link to={`/person#${handle}`} className={`${smallLinkClass} justify-center`}>
            ยกเลิก
          </Link>
          {shown && (
            <>
              {/* The follow-up it closes does not come back, so it stands last, behind a line (DESIGN.md). */}
              <span
                aria-hidden="true"
                className="mx-1.5 h-[30px] w-px bg-line max-sm:mx-0 max-sm:h-px max-sm:w-full"
              />
              <SaveButton
                label="ยืนยันว่าขึ้นทะเบียนผิดพลาด"
                saving={saving.isPending}
                className={`${irreversibleButtonClass} max-sm:w-full`}
              />
            </>
          )}
        </div>
      )}
    </form>
  );
}

function Consequences({
  consequences: { to, kept, cancelsTransfers },
  reversal,
  rejoinsLists,
}: {
  consequences: ErrorConsequences;
  reversal: boolean;
  rejoinsLists: boolean;
}) {
  const told: ReactNode[] = reversal
    ? [
        `สถานะกลับเป็น “${REGISTRATION_STATUS_LABEL[to]}”${rejoinsLists ? ' และชื่อนี้กลับเข้ารายชื่อและยอดนับ' : ''}`,
        'การติดตามที่ปิดไปแล้วจะไม่เปิดใหม่ ถ้ายังต้องติดตาม ให้เริ่มใหม่ในโมดูลนั้น',
      ]
    : [
        'ชื่อนี้จะไม่อยู่ในรายชื่อและยอดนับคนในความดูแลอีก แต่ยังค้นหาเจอพร้อมสถานะนี้',
        // The one thing a reversal does not undo.
        <strong className="font-bold">การติดตามในโมดูลอื่นที่ยังเปิดอยู่จะปิด และไม่เปิดคืนแม้ยกเลิกภายหลัง</strong>,
        ...(cancelsTransfers.length > 0
          ? [
              `คำขอโอนของ ${cancelsTransfers.map(({ name }) => name).join(', ')} ที่รอ สสอ. ตัดสินจะถูกยกเลิก และไม่กลับมาแม้ยกเลิกเครื่องหมายภายหลัง`,
            ]
          : []),
      ];
  const { memberships, residence, responsibleUnit, supportingUnits } = kept;
  const keepsAny =
    memberships.length > 0 ||
    residence !== null ||
    responsibleUnit.kind === 'unit' ||
    supportingUnits.length > 0;
  return (
    <section
      aria-labelledby="error-mark-does"
      className="space-y-2 rounded-xl border border-line bg-card p-4 text-pretty"
    >
      <h2 id="error-mark-does" className="text-title font-bold">
        {reversal ? 'เมื่อยกเลิกแล้ว' : 'เมื่อยืนยันแล้ว'}
      </h2>
      {told.map((line, index) => (
        <p key={index}>{line}</p>
      ))}
      <p>{keepsAny ? 'ข้อมูลในทะเบียนและประวัติยังอยู่ทั้งหมด รวมถึง' : 'ข้อมูลในทะเบียนและประวัติยังอยู่ทั้งหมด'}</p>
      {keepsAny && (
        <dl className="divide-y divide-rule">
          <FactRows facts={kept} />
        </dl>
      )}
    </section>
  );
}
