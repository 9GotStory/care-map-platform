import { useId, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { DataQualityTag } from '@/components/shell/data-quality-tag';
import { smallLinkClass } from '@/components/shell/page-style';
import { NOT_ACTIVE, REGISTRATION_STATUS_LABEL } from '@/lib/person-labels';
import { wayBackState, type WayBack } from '@/lib/way-back';
import type { TransferCancellation } from '@shared/schemas/work-queues';
import { FactRow } from './facts-list';
import { placeText, settledText } from './item-text';
import { ItemView, ReadItem, Resolution } from './opened-item';
import { RecordStateContext, recordStateOf } from './record-state';
import { CurrentUnitText, ResponsibleUnitText } from './responsible-unit-text';
import { stampText } from './stamp-text';
import { TransferDecisionForm } from './transfer-decision-form';
import { transferQueryOptions, type TransferAnswer, type TransferView } from './transfer-queries';
import { VitalStatusText } from './vital-status-text';
import type { OpenedItem } from './work-queue';

/** What cancelled a request that nobody decided (story 117). */
const CANCELLED_BECAUSE: Record<TransferCancellation, string> = {
  deceased: 'คนนี้เสียชีวิต',
  registered_in_error: 'รายชื่อนี้ขึ้นทะเบียนผิดพลาด',
};

/** The units of a Transfer, the one that has the Person first. */
export const FromUnitToUnit = ({ from, to }: { from: { name: string }; to: { name: string } }) => (
  <>
    <span className="text-mute">จาก</span> {from.name} <span className="text-mute">ไป</span>{' '}
    <span className="font-semibold">{to.name}</span>
  </>
);

/** One Transfer request to decide (Spec #4 stories 8, 111–113): what is asked, then the decision. */
export function TransferReview(opened: OpenedItem) {
  return (
    <ReadItem query={transferQueryOptions(opened.handle)}>
      {(view, readAgain) => <ReviewedTransfer {...opened} view={view} readAgain={readAgain} />}
    </ReadItem>
  );
}

function ReviewedTransfer({
  handle,
  path,
  takesFocus,
  onDecided,
  onNext,
  view,
  readAgain,
}: OpenedItem & { view: TransferView; readAgain: () => Promise<void> }) {
  const { request, person, cannotApprove } = view;
  const { resolution } = request;
  const [overtaken, setOvertaken] = useState(false);
  const said: Record<TransferAnswer, string> = {
    approval: `อนุมัติการโอนแล้ว: ${person.fullName} ไป ${request.receivingUnit.name}`,
    rejection: `บันทึกว่าไม่อนุมัติการโอนแล้ว: ${person.fullName}`,
  };
  return (
    <ItemView
      about={person.fullName}
      asks="ขอโอนหน่วยรับผิดชอบ"
      item={request}
      stands={resolution ? settledText(resolution.outcome).state : undefined}
      raised={`${request.requestingUnit.name} ขอเมื่อ ${stampText(request.opened)}`}
      takesFocus={takesFocus}
    >
      <dl className="divide-y divide-rule rounded-xl border border-line bg-card px-4 py-2">
        <FactRow what="หน่วยบริการหลักที่รับผิดชอบ">
          <FromUnitToUnit from={request.currentUnit} to={request.receivingUnit} />
        </FactRow>
        <FactRow what="เหตุผลที่ขอ">
          <span className="text-pretty whitespace-pre-line">{request.reason}</span>
        </FactRow>
      </dl>
      <PersonNow person={person} wayBack={{ path, label: 'คำขอโอน' }} />
      {resolution ? (
        <Resolution
          title="ผลของคำขอ"
          resolution={resolution}
          why={
            resolution.cancelledBecause === null
              ? `เหตุผล: ${resolution.reason}`
              : `สาเหตุ: ${CANCELLED_BECAUSE[resolution.cancelledBecause]}`
          }
          overtaken={overtaken}
          overtakenBy="คำขอนี้สิ้นสุดไปก่อนแล้ว"
          onNext={onNext}
        />
      ) : (
        <>
          {cannotApprove !== null && <CannotApprove why={cannotApprove} person={person} />}
          <TransferDecisionForm
            requestHandle={handle}
            from={request.currentUnit.name}
            to={request.receivingUnit.name}
            canApprove={cannotApprove === null}
            onDecided={(answer) => onDecided(said[answer])}
            onOvertaken={async () => {
              await readAgain();
              setOvertaken(true);
            }}
            readAgain={readAgain}
          />
        </>
      )}
    </ItemView>
  );
}

/** The Person as they stand now, which may have changed since the request was made. */
function PersonNow({ person, wayBack }: { person: TransferView['person']; wayBack: WayBack }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="space-y-1 rounded-xl border border-line bg-card p-4">
      <h3 id={id} className="text-title font-bold">
        ข้อมูลตอนนี้
      </h3>
      <p className="break-words tabular-nums">
        {placeText(person) ?? <DataQualityTag>ยังไม่บันทึกที่อยู่</DataQualityTag>}
      </p>
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        <RecordStateContext value={recordStateOf(person)}>
          <CurrentUnitText unit={person.responsibleUnit} />
        </RecordStateContext>{' '}
        <span>ทะเบียน: {REGISTRATION_STATUS_LABEL[person.registrationStatus]}</span>{' '}
        <VitalStatusText status={person.vitalStatus} />
      </p>
      <Link
        to={`/person#${person.handle}`}
        state={wayBackState(wayBack)}
        className={smallLinkClass}
      >
        เปิดหน้าบุคคล
      </Link>
    </section>
  );
}

/** Why the request can only be rejected now, with what changed (story 118). */
function CannotApprove({ why, person }: { why: string; person: TransferView['person'] }) {
  const id = useId();
  const changed: ReactNode =
    why === 'RESPONSIBLE_UNIT_CHANGED' ? (
      <>
        หน่วยบริการหลักที่รับผิดชอบเปลี่ยนไปแล้วหลังจากส่งคำขอนี้ ตอนนี้:{' '}
        <ResponsibleUnitText unit={person.responsibleUnit} />
      </>
    ) : (
      <>
        {NOT_ACTIVE} แล้ว ตอนนี้: {REGISTRATION_STATUS_LABEL[person.registrationStatus]}
      </>
    );
  return (
    <div
      role="group"
      aria-labelledby={id}
      className="space-y-1 rounded-xl border-[1.5px] border-ink bg-card p-4"
    >
      <p id={id} className="font-bold">
        คำขอนี้อนุมัติไม่ได้แล้ว
      </p>
      <p className="text-pretty">{changed}</p>
      <p className="text-sm text-pretty text-mute">
        ปิดคำขอนี้ด้วยการไม่อนุมัติ ถ้ายังต้องโอน หน่วยส่งคำขอใหม่ได้
      </p>
    </div>
  );
}
