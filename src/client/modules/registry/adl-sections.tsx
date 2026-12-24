import { useMutation } from '@tanstack/react-query';
import { useId, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { DataQualityTag } from '@/components/shell/data-quality-tag';
import { secondaryButtonClass, textareaClass } from '@/components/shell/form-controls';
import { Field, invalidControl } from '@/components/shell/form-fields';
import { smallLinkClass } from '@/components/shell/page-style';
import { SaveButton } from '@/components/shell/save-button';
import { SaveFailure } from '@/components/shell/save-failure';
import { SavedNotice } from '@/components/shell/saved-notice';
import { NOT_ENTERED } from '@/lib/date-draft';
import { thaiDate } from '@/lib/thai-date';
import { ADL_ERROR_REASON_MAX_LENGTH } from '@shared/schemas/adl';
import { ADL_DATA_SOURCE_LABEL, ADL_MARK_REFUSAL, DEPENDENCY_LEVEL_LABEL } from './people-labels';
import { markAdlInError, usePersonReread, type PersonView } from './people-queries';
import { History } from '@/components/shell/history';
import { PastPeriod } from './person-history';
import { FactStamp, Missing, Section } from './person-section';
import {
  useNothingMissing,
  useRecordClosed,
  useRecordState,
  type RecordState,
} from './record-state';
import { stampText } from './stamp-text';

/**
 * The Person's Vulnerability Memberships (#15; brief §3): Bed-bound or Home-bound,
 * begun and ended from the Current Assessment, so each says when it began and why.
 */
export function MembershipsSection({ person }: { person: PersonView }) {
  const { memberships } = person;
  const nothingMissing = useNothingMissing();
  const known = person.sections.memberships.parts.every(({ state }) => state === 'recorded');
  return (
    <Section name="memberships" title="กลุ่มเปราะบาง" state={person.sections.memberships}>
      {!known && !nothingMissing ? (
        // Bed-bound and Home-bound follow the ADL result: without one, "none" would be a guess.
        <Missing>ยังบอกไม่ได้ จนกว่าจะมีผลประเมิน ADL</Missing>
      ) : memberships.current.length === 0 ? (
        // A settled fact, not a gap in the data: plain text, never violet (Third Language Rule).
        <p className="text-mute">ไม่มีกลุ่มเปราะบางที่มีผลอยู่</p>
      ) : (
        <ul>
          {memberships.current.map((membership) => (
            <li key={membership.vulnerabilityGroup} className="tabular-nums">
              <strong className="font-bold">
                {DEPENDENCY_LEVEL_LABEL[membership.vulnerabilityGroup]}
              </strong>{' '}
              ตั้งแต่ {thaiDate(membership.since)} · จากการประเมิน ADL{' '}
              <FactStamp recorded={membership.recorded} />
            </li>
          ))}
        </ul>
      )}
      <History label="ประวัติกลุ่มเปราะบาง" count={memberships.earlier.length}>
        {memberships.earlier.map((membership) => (
          <PastPeriod
            key={`${membership.vulnerabilityGroup}-${membership.from}-${membership.to}`}
            {...membership}
          >
            {DEPENDENCY_LEVEL_LABEL[membership.vulnerabilityGroup]}
          </PastPeriod>
        ))}
      </History>
    </Section>
  );
}

/**
 * The Current Assessment in the health section: what the Dependency Level at the head of the
 * page rests on, with its stamp. The level is said here only for a Deceased Person, whose head
 * leaves it out (#112).
 */
export function CurrentAssessment({ person: { adl, recorded } }: { person: PersonView }) {
  const closed = useRecordClosed();
  if (adl.state === 'not_assessed') return <DataQualityTag>ยังไม่ได้ประเมิน ADL</DataQualityTag>;
  if (adl.state === 'unknown') {
    return (
      <p>
        <DataQualityTag>ไม่ทราบผลประเมิน ADL</DataQualityTag> <FactStamp recorded={recorded.health} />
      </p>
    );
  }
  return (
    <p className="tabular-nums">
      <span className="text-mute">การประเมิน ADL: </span>
      {closed && (
        <>
          <strong className="font-bold">{DEPENDENCY_LEVEL_LABEL[adl.level]}</strong>
          {adl.provisional && ' (เกณฑ์ชั่วคราว)'} ·{' '}
        </>
      )}
      คะแนน {adl.totalScore}/20 · ประเมินเมื่อ {thaiDate(adl.carriedOutOn)}{' '}
      <FactStamp recorded={recorded.health} />
    </p>
  );
}

type HistoryEntry = PersonView['adlHistory'][number];

/**
 * Every ADL Assessment of the Person (#1 stories 97, 100), the one carried out
 * last first: an assessment carried out before the current one joins the history
 * without replacing it. None is ever edited.
 */
export function AdlHistory({
  handle,
  history,
}: {
  handle: string;
  history: PersonView['adlHistory'];
}) {
  const state = useRecordState();
  // One mark at a time, so nothing typed into another is lost.
  const [marking, setMarking] = useState<string | null>(null);
  const [marked, setMarked] = useState(false);
  if (history.length === 0) return null;
  return (
    <div className="space-y-1 pt-2">
      {marked && (
        <SavedNotice>
          <strong>บันทึกว่าการประเมินผิดพลาดแล้ว</strong>
          <span className="text-sm">การประเมินนั้นไม่นับแล้ว</span>
          {state === 'open' && (
            <Link to={`/person/adl-assessment#${handle}`} className={smallLinkClass}>
              บันทึกการประเมิน ADL ใหม่
            </Link>
          )}
        </SavedNotice>
      )}
      <History label="ประวัติการประเมิน ADL" count={history.length}>
        {history.map((entry) => (
          <li key={entry.handle} className="space-y-2 py-2 tabular-nums">
            <HistoryLine entry={entry} />
            {entry.canMarkInError &&
              (marking === entry.handle ? (
                <MarkInErrorForm
                  handle={handle}
                  assessment={entry.handle}
                  onDone={(saved) => {
                    setMarking(null);
                    setMarked(saved);
                  }}
                />
              ) : (
                <button
                  type="button"
                  // The visible words first, then which assessment (WCAG 2.5.3, label in name).
                  aria-label={`บันทึกว่าผิดพลาด… การประเมิน ${thaiDate(entry.carriedOutOn)}`}
                  disabled={marking !== null}
                  onClick={() => {
                    setMarked(false);
                    setMarking(entry.handle);
                  }}
                  className={secondaryButtonClass}
                >
                  บันทึกว่าผิดพลาด…
                </button>
              ))}
          </li>
        ))}
      </History>
    </div>
  );
}

function HistoryLine({ entry }: { entry: HistoryEntry }) {
  const { inError } = entry;
  if (inError === null) return <AssessmentText entry={entry} />;
  // Kept as it was recorded, struck through: it no longer counts, and nothing of it was edited.
  return (
    <>
      <s className="block text-mute">
        <AssessmentText entry={entry} />
      </s>{' '}
      <span className="block text-sm text-pretty break-words">
        <strong className="font-semibold">บันทึกผิดพลาด:</strong> {inError.reason}
        {inError.recorded && ` · ${stampText(inError.recorded)}`}
      </span>
    </>
  );
}

function AssessmentText({ entry }: { entry: HistoryEntry }) {
  return (
    <>
      <span className="block">
        {thaiDate(entry.carriedOutOn)} · คะแนน {entry.totalScore}/20{' '}
        {entry.level ? (
          <>
            {DEPENDENCY_LEVEL_LABEL[entry.level]}
            {/* Never taken for an endorsed result (#1 story 102). */}
            {entry.provisional && ' (เกณฑ์ชั่วคราว)'}
          </>
        ) : (
          <DataQualityTag>ไม่ทราบผลประเมิน ADL</DataQualityTag>
        )}
        {entry.current && <strong className="font-semibold"> · ครั้งปัจจุบัน</strong>}
      </span>{' '}
      <span className="block text-sm text-mute">
        {ADL_DATA_SOURCE_LABEL[entry.dataSource]} · ประเมินโดย {entry.assessor.name ?? 'ไม่ทราบชื่อ'}
        {/* The Dated Stamp Rule: an account assessor is its recorder; a named one is not. */}
        {entry.assessor.kind === 'named' && ` · บันทึกโดย ${entry.recorded?.by ?? 'ไม่ทราบชื่อ'}`}
      </span>
    </>
  );
}

/** What follows the mark: no Vulnerability Membership begins for someone who is not Active (#22). */
const MARK_CHANGES: Record<RecordState, string> = {
  open: 'ระดับภาวะพึ่งพิงและกลุ่มเปราะบางจะตามการประเมินครั้งก่อน',
  not_active: 'ระดับภาวะพึ่งพิงจะตามการประเมินครั้งก่อน และไม่มีกลุ่มเปราะบางเริ่มใหม่',
  closed: 'ระดับภาวะพึ่งพิงจะตามการประเมินครั้งก่อน กลุ่มเปราะบางไม่เปลี่ยน',
};

/**
 * Why the assessment was recorded in error (#1 story 99), confirmed before it is
 * saved. Nothing of the assessment is edited: it stops counting, and a new one is
 * recorded.
 */
function MarkInErrorForm({
  handle,
  assessment,
  onDone,
}: {
  handle: string;
  assessment: string;
  onDone: (saved: boolean) => void;
}) {
  const state = useRecordState();
  const reread = usePersonReread(handle);
  const [reason, setReason] = useState('');
  const [tried, setTried] = useState(false);
  const id = useId();
  const mark = useMutation({
    mutationFn: () => markAdlInError(handle, assessment, { reason: reason.trim() }),
    onSuccess: async () => {
      await reread();
      onDone(true);
    },
  });
  const missing = tried && reason.trim() === '';
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    mark.reset();
    setTried(true);
    if (reason.trim() !== '') mark.mutate();
  };
  return (
    <form noValidate onSubmit={onSubmit} className="space-y-3 border-l-2 border-line pl-3">
      <Field id={`${id}-reason`} label="เหตุผลที่บันทึกผิดพลาด" error={missing ? NOT_ENTERED : undefined}>
        {(control) => (
          <textarea
            {...control}
            maxLength={ADL_ERROR_REASON_MAX_LENGTH}
            className={`${textareaClass} ${invalidControl}`}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />
        )}
      </Field>
      <p className="text-sm text-pretty text-mute">การประเมินนี้จะไม่นับอีก {MARK_CHANGES[state]}</p>
      {mark.isError && <SaveFailure failure={mark.error} reasons={ADL_MARK_REFUSAL} />}
      <div className="flex flex-wrap items-center gap-4 max-sm:flex-col max-sm:items-stretch">
        <SaveButton
          label="ยืนยันว่าผิดพลาด"
          saving={mark.isPending}
          className={`${secondaryButtonClass} max-sm:w-full`}
        />
        <button
          type="button"
          onClick={() => onDone(false)}
          className={`${smallLinkClass} justify-center`}
        >
          ยกเลิก
        </button>
      </div>
    </form>
  );
}
