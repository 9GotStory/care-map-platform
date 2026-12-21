import {
  MAX_REFERRAL_DESCRIPTION_LENGTH,
  SCREENING_ANSWERS,
  type FollowUpChannel,
  type FollowUpResult,
} from '@shared/schemas/pm25-follow-up';
import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { controlClass, secondaryButtonClass } from '@/components/shell/form-controls';
import { Field, invalidControl } from '@/components/shell/form-fields';
import { LOADING } from '@/components/shell/loading-placeholder';
import { MomentFields } from '@/components/shell/moment-fields';
import { CheckRows, RadioRows } from '@/components/shell/radio-rows';
import { CHANNEL_WORD, RESULT_WORD, SCREENING_WORD } from './follow-up-labels';
import type {
  FollowUpDraft,
  FollowUpField,
  FollowUpProblems,
  ReferralChoice,
} from './follow-up-draft';
import type { FollowUpOptions } from './follow-up-record-queries';
import { legendClass } from './pm25-style';

/** Every field of a follow-up a panel names an ID for. */
export type FollowUpFieldId = FollowUpField | 'advice' | 'measures' | 'referral';

const CHANNELS: readonly FollowUpChannel[] = ['phone', 'home_visit'];
const RESULTS: readonly FollowUpResult[] = ['reached', 'unreachable'];
const REFERRALS: readonly { value: ReferralChoice; label: string }[] = [
  { value: 'none', label: 'ไม่ส่งต่อ' },
  { value: 'service_unit', label: 'หน่วยบริการหรือโรงพยาบาล' },
  { value: 'other', label: 'ที่อื่น' },
];

/**
 * What a follow-up records, in DESIGN.md's option rows, with typing only for a destination
 * elsewhere (Spec #3 stories 44–48): how and with what result; then, for someone reached, the
 * advice, the measures, the screening as far as any is approved, and any referral; then when.
 */
export function FollowUpFields({
  idOf,
  draft,
  options,
  problems,
  onChange,
  referralKept,
}: {
  idOf: (field: FollowUpFieldId) => string;
  draft: FollowUpDraft;
  options: UseQueryResult<FollowUpOptions>;
  problems: FollowUpProblems;
  onChange: (changed: Partial<FollowUpDraft>) => void;
  /** Said in place of the referral's choices, where its outcome is recorded and it stays as it is. */
  referralKept?: ReactNode;
}) {
  return (
    <div className="space-y-4">
      <RadioRows
        id={idOf('channel')}
        legend="ช่องทาง"
        legendClass={legendClass}
        value={draft.channel}
        options={CHANNELS.map((value) => ({ value, label: CHANNEL_WORD[value] }))}
        error={problems.channel}
        onChange={(channel) => onChange({ channel })}
        tone="haze"
        columns={2}
      />
      <RadioRows
        id={idOf('result')}
        legend="ผล"
        legendClass={legendClass}
        value={draft.result}
        options={RESULTS.map((value) => ({ value, label: RESULT_WORD[value] }))}
        error={problems.result}
        onChange={(result) => onChange({ result })}
        tone="haze"
        columns={2}
      />
      {draft.result === 'reached' && (
        <Offered options={options}>
          {(offered) => (
            <>
              <ChosenFrom offered={offered} idOf={idOf} draft={draft} onChange={onChange} />
              <Screening
                screening={offered.screening}
                id={idOf('screening')}
                draft={draft}
                error={problems.screening}
                onChange={onChange}
              />
              {referralKept ?? (
                <ReferralFields
                  destinations={offered.destinations}
                  idOf={idOf}
                  draft={draft}
                  problems={problems}
                  onChange={onChange}
                />
              )}
            </>
          )}
        </Offered>
      )}
      <MomentFields
        ids={{ on: idOf('on'), time: idOf('time') }}
        labels={{ on: 'วันที่ติดตามจริง', time: 'เวลา' }}
        value={draft.at}
        errors={problems}
        onChange={(at) => onChange({ at, timed: true })}
      />
    </div>
  );
}

/** What there is to choose from, once read; until then, or if it cannot be, says so. */
function Offered({
  options,
  children,
}: {
  options: UseQueryResult<FollowUpOptions>;
  children: (offered: FollowUpOptions) => ReactNode;
}) {
  if (options.data) return children(options.data);
  if (options.isError) {
    return (
      <div className="space-y-2 rounded-lg border border-line bg-paper p-3">
        <p className="text-pretty">โหลดรายการคำแนะนำและปลายทางไม่สำเร็จ ช่องทางและผลยังบันทึกได้</p>
        <button
          type="button"
          className={secondaryButtonClass}
          onClick={() => void options.refetch()}
        >
          โหลดรายการอีกครั้ง
        </button>
      </div>
    );
  }
  return <p className="text-mute">{LOADING}</p>;
}

/** The advice given and the measures provided, from the declared lists; none chosen is fine. */
function ChosenFrom({
  offered: { lists, advice, measures },
  idOf,
  draft,
  onChange,
}: {
  offered: FollowUpOptions;
  idOf: (field: 'advice' | 'measures') => string;
  draft: FollowUpDraft;
  onChange: (changed: Partial<FollowUpDraft>) => void;
}) {
  if (lists === null) {
    return <Note>ยังไม่มีรายการคำแนะนำและสิ่งที่มอบให้ที่อนุมัติ จึงยังบันทึกส่วนนี้ไม่ได้</Note>;
  }
  const rows = (offered: typeof advice) =>
    offered.map(({ code, label }) => ({ value: code, label }));
  return (
    <>
      <CheckRows
        id={idOf('advice')}
        legend="คำแนะนำที่ให้ (เลือกได้หลายข้อ)"
        legendClass={legendClass}
        values={draft.advice}
        options={rows(advice)}
        onChange={(chosen) => onChange({ advice: chosen })}
        tone="haze"
      />
      <CheckRows
        id={idOf('measures')}
        legend="สิ่งที่มอบให้ (เลือกได้หลายข้อ)"
        legendClass={legendClass}
        values={draft.measures}
        options={rows(measures)}
        onChange={(chosen) => onChange({ measures: chosen })}
        tone="haze"
      />
      {lists.synthetic && <p className="text-sm text-mute">รายการสมมติ ใช้กับข้อมูลจำลองเท่านั้น</p>}
    </>
  );
}

/** Warning-sign Screening, only as the approved items ask (story 47); none approved, none asked. */
function Screening({
  screening,
  id,
  draft,
  error,
  onChange,
}: {
  screening: FollowUpOptions['screening'];
  id: string;
  draft: FollowUpDraft;
  error: string | undefined;
  onChange: (changed: Partial<FollowUpDraft>) => void;
}) {
  if (screening === null) {
    return (
      <div>
        <p className={legendClass}>คัดกรองสัญญาณเตือน</p>
        <Note>ยังไม่มีชุดคำถามคัดกรองสัญญาณเตือนที่อนุมัติ จึงยังบันทึกส่วนนี้ไม่ได้</Note>
      </div>
    );
  }
  return (
    <fieldset id={id} className="space-y-2">
      <legend className={legendClass}>คัดกรองสัญญาณเตือน</legend>
      {screening.items.map(({ code, label }) => (
        <RadioRows
          key={code}
          id={`${id}-${code}`}
          legend={label}
          legendClass="mb-1 text-pretty"
          value={draft.answers[code] ?? ''}
          options={SCREENING_ANSWERS.map((value) => ({ value, label: SCREENING_WORD[value] }))}
          error={draft.answers[code] === undefined ? error : undefined}
          onChange={(answer) => onChange({ answers: { ...draft.answers, [code]: answer } })}
          tone="haze"
          columns={2}
        />
      ))}
    </fieldset>
  );
}

/** Where the Person was sent, if anywhere: a unit of master data by name, or elsewhere in words. */
function ReferralFields({
  destinations,
  idOf,
  draft,
  problems,
  onChange,
}: {
  destinations: FollowUpOptions['destinations'];
  idOf: (field: 'referral' | 'destination' | 'description') => string;
  draft: FollowUpDraft;
  problems: FollowUpProblems;
  onChange: (changed: Partial<FollowUpDraft>) => void;
}) {
  return (
    <div className="space-y-2">
      <RadioRows
        id={idOf('referral')}
        legend="ส่งต่อ"
        legendClass={legendClass}
        value={draft.referral}
        options={REFERRALS}
        onChange={(referral) => onChange({ referral })}
        tone="haze"
      />
      {draft.referral === 'service_unit' && (
        <Field id={idOf('destination')} label="ปลายทาง" error={problems.destination}>
          {(control) => (
            <select
              {...control}
              className={`${controlClass} ${invalidControl} w-full`}
              value={draft.destination}
              onChange={(event) => onChange({ destination: event.target.value })}
            >
              <option value="">เลือก</option>
              {destinations.map(({ serviceUnitId, name }) => (
                <option key={serviceUnitId} value={serviceUnitId}>
                  {name}
                </option>
              ))}
            </select>
          )}
        </Field>
      )}
      {draft.referral === 'other' && (
        <Field id={idOf('description')} label="ระบุปลายทาง" error={problems.description}>
          {(control) => (
            <input
              {...control}
              autoComplete="off"
              maxLength={MAX_REFERRAL_DESCRIPTION_LENGTH}
              className={`${controlClass} ${invalidControl}`}
              value={draft.description}
              onChange={(event) => onChange({ description: event.target.value })}
            />
          )}
        </Field>
      )}
    </div>
  );
}

/** Something there is none of yet, said plainly: never as if it were checked and fine. */
/** What cannot be recorded yet, or cannot be changed, and why. */
export const Note = ({ children }: { children: ReactNode }) => (
  <p className="rounded-lg border border-line bg-paper px-3 py-2 text-sm text-pretty">{children}</p>
);
