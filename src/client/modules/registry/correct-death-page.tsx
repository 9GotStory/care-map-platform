import { useMutation, useQuery } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { focusField } from '@/components/shell/focus-field';
import { registryPrimaryButtonClass } from '@/components/shell/form-controls';
import { PageReadState } from '@/components/shell/page-read-state';
import { pageTitleClass, smallLinkClass } from '@/components/shell/page-style';
import { SaveButton } from '@/components/shell/save-button';
import { SaveFailure } from '@/components/shell/save-failure';
import { failureCode } from '@/lib/failure-code';
import { thaiDate } from '@/lib/thai-date';
import { useDocumentTitle } from '@/lib/use-document-title';
import { usePageRead } from '@/lib/use-page-read';
import { CannotOpen } from './cannot-open';
import { DEATH_CORRECTION_REFUSAL, fromDeathSource } from './death-labels';
import {
  correctDeath,
  personQueryOptions,
  usePersonReread,
  type PersonView,
} from './people-queries';
import { ReasonField } from './reason-field';
import { savedState } from './saved-state';

const REASON_ID = 'death-correction-reason';

/**
 * Correcting a mistaken record of death, or a report that was not true (#21; #1 story 114), by
 * the office. It says first what comes back, which is the Vital Status alone, and what does not.
 */
export function CorrectDeathPage() {
  useDocumentTitle('แก้ไขการบันทึกการเสียชีวิต');
  const handle = useLocation().hash.slice(1);
  const person = useQuery({ ...personQueryOptions(handle), enabled: handle !== '' });
  const read = usePageRead(person);
  const code = failureCode(read.failure);
  const correctable =
    person.data === undefined ||
    (person.data.canCorrectDeath && person.data.vitalStatus !== 'alive');

  if (handle === '' || code === 'PERSON_NOT_FOUND' || code === 'FORBIDDEN' || !correctable) {
    return (
      <CannotOpen
        title="เปิดหน้านี้ไม่ได้"
        reason="การแก้ไขการบันทึกการเสียชีวิตเริ่มได้จากหน้าบุคคลที่มีการบันทึกไว้ โดยเจ้าหน้าที่ สสอ. เท่านั้น"
      />
    );
  }
  return (
    <section className="max-w-2xl space-y-5">
      <div className="space-y-1">
        <Link to={`/person#${handle}`} className={smallLinkClass}>
          ‹ หน้าบุคคล
        </Link>
        <h1 className={pageTitleClass}>แก้ไขการบันทึกการเสียชีวิต</h1>
      </div>
      {read.status !== 'ready' || person.data === undefined ? (
        <PageReadState read={read} title="โหลดหน้าบุคคลไม่สำเร็จ" />
      ) : (
        <CorrectionForm handle={handle} person={person.data} />
      )}
    </section>
  );
}

function CorrectionForm({ handle, person }: { handle: string; person: PersonView }) {
  const navigate = useNavigate();
  const reread = usePersonReread(handle);
  const [reason, setReason] = useState('');
  const [tried, setTried] = useState(false);
  // What is corrected, as the form opened: the page reads the Person again before it is left.
  const [{ vitalStatus, vitalStatusRecord: record }] = useState(person);
  const confirmed = vitalStatus === 'deceased';
  const correct = useMutation({
    mutationFn: (why: string) => correctDeath(handle, { reason: why }),
    onSuccess: async () => {
      // Left first: once read again, there is no death left here to correct.
      void navigate(`/person#${handle}`, {
        replace: true,
        state: savedState({ kind: 'deathCorrected' }),
      });
      await reread();
    },
  });
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    correct.reset();
    setTried(true);
    if (reason.trim() === '') {
      focusField(REASON_ID);
      return;
    }
    correct.mutate(reason.trim());
  };
  return (
    <form noValidate onSubmit={onSubmit} className="space-y-5">
      <div className="space-y-1 rounded-xl border border-line bg-card p-4">
        <p className="font-semibold break-words">{person.fullName}</p>
        {record && (
          <p className="text-sm tabular-nums">
            {confirmed
              ? `บันทึกไว้ว่าเสียชีวิต ${thaiDate(record.effectiveOn)} ${fromDeathSource(record.source)}`
              : `มีข่าวว่าเสียชีวิต ${fromDeathSource(record.source)}`}
          </p>
        )}
      </div>
      <ReasonField
        id={REASON_ID}
        value={reason}
        error={tried && reason.trim() === '' ? 'ระบุเหตุผลที่แก้ไข' : undefined}
        onChange={setReason}
      />
      <section
        aria-labelledby="death-correction-brings"
        className="space-y-2 rounded-xl border border-line bg-card p-4 text-pretty"
      >
        <h2 id="death-correction-brings" className="text-title font-bold">
          เมื่อแก้ไขแล้ว
        </h2>
        <p>สถานะการมีชีวิตกลับเป็น “มีชีวิต”</p>
        {confirmed ? (
          <>
            <p>ที่อยู่ กลุ่มเปราะบาง และหน่วยรับผิดชอบยังไม่กลับมา คุณจะตรวจและคืนทีละรายการในหน้าบุคคล</p>
            <p>การติดตามที่ปิดไปแล้วจะไม่เปิดใหม่ ถ้ายังต้องติดตาม ให้เริ่มใหม่ในโมดูลนั้น</p>
          </>
        ) : (
          <p>ไม่มีข้อมูลใดสิ้นสุดเพราะข่าวนี้ จึงไม่มีอะไรต้องคืน</p>
        )}
      </section>
      {correct.isError && (
        <SaveFailure
          failure={correct.error}
          reasons={DEATH_CORRECTION_REFUSAL}
          whenUnsure="เปิดหน้าบุคคลเพื่อดูสถานะการมีชีวิตก่อนบันทึกอีกครั้ง"
        />
      )}
      <div className="flex flex-wrap items-center gap-4 max-sm:flex-col max-sm:items-stretch">
        <SaveButton
          label="บันทึกการแก้ไข"
          saving={correct.isPending}
          className={`${registryPrimaryButtonClass} max-sm:w-full`}
        />
        <Link to={`/person#${handle}`} className={`${smallLinkClass} justify-center`}>
          ยกเลิก
        </Link>
      </div>
    </form>
  );
}
