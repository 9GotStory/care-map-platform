import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { registryPrimaryButtonClass } from '@/components/shell/form-controls';
import { DateFields, ErrorSummary, Part } from '@/components/shell/form-fields';
import { PageReadState } from '@/components/shell/page-read-state';
import { SaveButton } from '@/components/shell/save-button';
import { SaveFailure } from '@/components/shell/save-failure';
import { thaiCalendarDateAt, thaiDate } from '@/lib/thai-date';
import { usePageRead } from '@/lib/use-page-read';
import { addressLine } from './address-line';
import { groupChangesText } from './adl-draft';
import { AdlFields } from './adl-fields';
import { Choice } from './choice';
import { DwellingPicker } from './dwelling-picker';
import { FactRows } from './facts-list';
import { DEPENDENCY_LEVEL_LABEL } from './people-labels';
import {
  registrationOptionsQueryOptions,
  returnToActive,
  type PersonView,
  type RegistrationOptions,
} from './people-queries';
import { ReasonField } from './reason-field';
import { CurrentStatus } from './registration-status-lines';
import { ResponsibleUnitField } from './responsible-unit-field';
import {
  emptyReturn,
  RETURN_FIELD_LABEL,
  returnNeedsOf,
  returnOf,
  returnOutcomeOf,
  type ReturnDraft,
  type ReturnField,
  type ReturnNeeds,
} from './return-draft';
import { ERROR_REVERSAL, RETURN_REFUSAL } from './status-labels';
import { LOOK_AT_STATUS, StatusFormActions, StatusPage } from './status-page';
import { useStatusSave } from './use-status-save';

const fieldId = (field: ReturnField) => `return-${field}`;

/**
 * Return to Active (#22; #1 story 116; ADR-0008): the same Person again, from when and why, and
 * only what a registration needs and has ended since. What never ended is shown as it stands.
 */
export function ReturnToActivePage() {
  return (
    <StatusPage
      title="กลับเข้าทะเบียน"
      changes={['return_to_active']}
      refused="การกลับเข้าทะเบียนเริ่มได้จากหน้าบุคคลของคนที่ย้ายออกหรือพักทะเบียนเท่านั้น"
    >
      {(handle, person) => <ReturnWithOptions handle={handle} person={person} />}
    </StatusPage>
  );
}

/** Villages and units are read only where the form asks for one of them. */
function ReturnWithOptions({ handle, person }: { handle: string; person: PersonView }) {
  // As the form opened: what a colleague ends meanwhile is refused by the server, never lost here.
  const [needs] = useState(() => returnNeedsOf(person));
  const asks = needs.home || needs.unit;
  const options = useQuery({ ...registrationOptionsQueryOptions, enabled: asks });
  const read = usePageRead(options);
  if (asks && (read.status !== 'ready' || options.data === undefined)) {
    return <PageReadState read={read} title="โหลดแบบฟอร์มกลับเข้าทะเบียนไม่สำเร็จ" />;
  }
  return <ReturnForm handle={handle} person={person} needs={needs} options={options.data} />;
}

function ReturnForm({
  handle,
  person,
  needs,
  options,
}: {
  handle: string;
  person: PersonView;
  needs: ReturnNeeds;
  options: RegistrationOptions | undefined;
}) {
  const [draft, setDraft] = useState<ReturnDraft>(() => emptyReturn(Date.now(), needs));
  // Today as the form opened: a return is never dated after it.
  const [today] = useState(() => thaiCalendarDateAt(Date.now()));
  const [attempts, setAttempts] = useState(0);
  const summary = useRef<HTMLDivElement>(null);
  const { failure, ...saving } = useStatusSave(handle, {
    save: (input: Parameters<typeof returnToActive>[1]) => returnToActive(handle, input),
    saved: { kind: 'returnedToActive' },
  });
  const record = person.registrationStatusRecord;
  const checked = returnOf(
    draft,
    needs,
    today,
    record
      ? {
          day: record.effectiveOn,
          // A reversal is dated the day it was made, not the day the status it gave back began.
          what: record.operation === 'error_reversal' ? ERROR_REVERSAL : 'สถานะปัจจุบันเริ่มมีผล',
        }
      : undefined,
  );
  const problems = attempts > 0 && 'problems' in checked ? checked.problems : [];
  const errorOf = (field: ReturnField) => problems.find((item) => item.field === field)?.message;
  const change = (changed: Partial<ReturnDraft>) =>
    setDraft((current) => ({ ...current, ...changed }));

  useEffect(() => {
    if (attempts > 0) summary.current?.focus();
  }, [attempts]);

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    saving.reset();
    if ('problems' in checked) setAttempts((count) => count + 1);
    else saving.mutate(checked.returning);
  };

  return (
    <form noValidate onSubmit={onSubmit} className="space-y-5">
      <CurrentStatus person={person} />
      <StillStands person={person} />
      <DateFields
        id={fieldId('on')}
        legend={RETURN_FIELD_LABEL.on}
        value={draft.on}
        error={errorOf('on')}
        onChange={(on) => change({ on })}
      />
      <ReasonField
        id={fieldId('reason')}
        value={draft.reason}
        error={errorOf('reason')}
        onChange={(reason) => change({ reason })}
      />
      {needs.home && options && (
        <Part title={RETURN_FIELD_LABEL.home}>
          {needs.lastAddress && (
            <Choice
              id={fieldId('home')}
              name="return-home"
              legend="อยู่ที่ไหน"
              value={draft.home}
              options={[
                { value: 'last', label: 'บ้านเดิม', hint: addressLine(needs.lastAddress) },
                { value: 'other', label: 'ที่อยู่อื่น' },
              ]}
              error={errorOf('home')}
              onChange={(home) => change({ home })}
            />
          )}
          {draft.home === 'other' && (
            <DwellingPicker
              idPrefix="return"
              draft={draft.dwelling}
              options={options}
              onChange={(changed) =>
                setDraft((current) => ({
                  ...current,
                  dwelling: { ...current.dwelling, ...changed },
                }))
              }
              errorOf={errorOf}
            />
          )}
        </Part>
      )}
      {needs.unit && options && (
        <ResponsibleUnitField
          id={fieldId('responsibleUnit')}
          value={draft.responsibleUnit}
          units={options.serviceUnits}
          error={errorOf('responsibleUnit')}
          onChange={(responsibleUnit) => change({ responsibleUnit })}
        />
      )}
      <Part title="เหตุที่อยู่ในทะเบียน">
        <LastAssessment person={person} />
        {needs.explained ? (
          <Choice
            id="return-assessment"
            name="return-assessment"
            legend="ผลประเมิน ADL"
            value={draft.assessment}
            options={[
              { value: 'last', label: 'ใช้ข้อมูลที่มีอยู่' },
              { value: 'new', label: 'ประเมินใหม่' },
            ]}
            onChange={(assessment) => change({ assessment })}
          />
        ) : (
          <p className="text-pretty">ยังไม่มีผลประเมินที่เป็นเหตุให้อยู่ในทะเบียน จึงต้องประเมินใหม่</p>
        )}
        {draft.assessment === 'new' && (
          <AdlFields
            idOf={fieldId}
            draft={draft.adl}
            errorOf={errorOf}
            onChange={(changed) =>
              setDraft((current) => ({ ...current, adl: { ...current.adl, ...changed } }))
            }
          />
        )}
        <Outcome draft={draft} person={person} />
      </Part>
      {problems.length > 0 && (
        <ErrorSummary
          ref={summary}
          problems={problems}
          labels={RETURN_FIELD_LABEL}
          idOf={fieldId}
        />
      )}
      {failure && (
        <SaveFailure failure={failure} reasons={RETURN_REFUSAL} whenUnsure={LOOK_AT_STATUS} />
      )}
      <StatusFormActions handle={handle}>
        <SaveButton
          label="บันทึกการกลับเข้าทะเบียน"
          saving={saving.isPending}
          className={`${registryPrimaryButtonClass} max-sm:w-full`}
        />
      </StatusFormActions>
    </form>
  );
}

/** What never ended, and so is not asked for; only a new ADL Assessment may still end a group. */
function StillStands({ person }: { person: PersonView }) {
  const { dwelling, responsibleUnit } = person;
  const memberships = person.memberships.current.map(
    ({ vulnerabilityGroup }) => vulnerabilityGroup,
  );
  const supportingUnits = person.supportingUnits.current;
  const none =
    memberships.length === 0 &&
    dwelling === null &&
    responsibleUnit.kind !== 'unit' &&
    supportingUnits.length === 0;
  if (none) return null;
  return (
    <section
      aria-labelledby="return-stands"
      className="space-y-1 rounded-xl border border-line bg-card p-4"
    >
      <h2 id="return-stands" className="text-title font-bold">
        สิ่งที่ยังไม่สิ้นสุด
      </h2>
      <dl className="divide-y divide-rule">
        <FactRows facts={{ memberships, residence: dwelling, responsibleUnit, supportingUnits }} />
      </dl>
    </section>
  );
}

function LastAssessment({ person: { adl, temporaryReasonStands } }: { person: PersonView }) {
  return (
    <div className="space-y-1 text-pretty tabular-nums">
      {adl.state === 'assessed' ? (
        <p>
          ผลล่าสุด: <strong className="font-bold">{DEPENDENCY_LEVEL_LABEL[adl.level]}</strong> คะแนน{' '}
          {adl.totalScore}/20 · ประเมินเมื่อ {thaiDate(adl.carriedOutOn)}
          {adl.provisional && ' (เกณฑ์ชั่วคราว)'}
        </p>
      ) : (
        <p>{adl.state === 'unknown' ? 'ไม่ทราบผลประเมิน ADL' : 'ยังไม่ได้ประเมิน ADL'}</p>
      )}
      {temporaryReasonStands && <p>มีเหตุผลชั่วคราวจากโมดูลอื่นอยู่แล้ว</p>}
    </div>
  );
}

/** What the return changes, or that nothing yet explains it, said before saving. */
function Outcome({ draft, person }: { draft: ReturnDraft; person: PersonView }) {
  const outcome = returnOutcomeOf(draft, person);
  if (outcome === undefined) return null;
  return (
    <p role="status" className="font-semibold text-pretty">
      {outcome.explained
        ? `เมื่อกลับเข้าทะเบียน: ${groupChangesText(outcome) || 'กลุ่มเปราะบางไม่เปลี่ยน'}`
        : 'ผลนี้ยังไม่มีเหตุให้กลับเข้าทะเบียน'}
    </p>
  );
}
