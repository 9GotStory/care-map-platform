import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { registryPrimaryButtonClass } from '@/components/shell/form-controls';
import { DateFields, ErrorSummary } from '@/components/shell/form-fields';
import { smallLinkClass } from '@/components/shell/page-style';
import { SaveButton } from '@/components/shell/save-button';
import { SaveFailure } from '@/components/shell/save-failure';
import { REGISTRATION_STATUS_LABEL } from '@/lib/person-labels';
import { thaiCalendarDateAt } from '@/lib/thai-date';
import { Choice } from './choice';
import { ErrorMarkForm } from './error-mark-form';
import { DEPENDENCY_LEVEL_LABEL } from './people-labels';
import { recordMovedOut, setInactive, type PersonView } from './people-queries';
import { ReasonField } from './reason-field';
import {
  emptyStatusDraft,
  statusChangeOf,
  type StatusDraft,
  type StatusField,
} from './status-draft';
import { STATUS_REFUSAL } from './status-labels';
import { LOOK_AT_STATUS, StatusFormActions, StatusPage } from './status-page';
import { useStatusSave } from './use-status-save';

const CHANGES = ['moved_out', 'set_inactive', 'registered_in_error'] as const;
type Change = (typeof CHANGES)[number];

/** What happened, in the words of the status that follows. */
const CHOICE: Record<Change, { label: string; hint: string }> = {
  moved_out: {
    label: REGISTRATION_STATUS_LABEL.moved_out,
    hint: 'ไปอยู่นอกอำเภอแล้ว ไม่ใช่ย้ายบ้านภายในอำเภอ',
  },
  set_inactive: {
    label: REGISTRATION_STATUS_LABEL.inactive,
    hint: 'ทบทวนแล้วไม่มีเหตุให้อยู่ในทะเบียน',
  },
  registered_in_error: {
    label: REGISTRATION_STATUS_LABEL.registered_in_error,
    hint: 'ไม่ควรมีรายการนี้ตั้งแต่แรก ดูผลที่จะเกิดก่อนยืนยัน',
  },
};

/**
 * Changing the Registration Status of a Person (#22; #1 stories 115, 117): which of the changes
 * this reader may make happened is asked first, unless there is only one.
 */
export function ChangeStatusPage() {
  return (
    <StatusPage
      title="เปลี่ยนสถานะการขึ้นทะเบียน"
      changes={CHANGES}
      refused="การเปลี่ยนสถานะเริ่มได้จากหน้าบุคคลของคนที่บัญชีของคุณเปลี่ยนสถานะได้เท่านั้น"
    >
      {(handle, person) => <StatusChange handle={handle} person={person} />}
    </StatusPage>
  );
}

function StatusChange({ handle, person }: { handle: string; person: PersonView }) {
  const offered = CHANGES.filter((change) => person.statusChangesOffered.includes(change));
  const [chosen, setChosen] = useState<Change | ''>('');
  const only = offered.length === 1 ? offered[0] : undefined;
  const change = only ?? chosen;
  return (
    <div className="space-y-5">
      {only ? (
        <div className="space-y-0.5">
          <h2 className="text-title font-bold">{CHOICE[only].label}</h2>
          <p className="text-sm text-pretty text-mute">{CHOICE[only].hint}</p>
        </div>
      ) : (
        <Choice
          id="status-change"
          name="status-change"
          legend="เกิดอะไรขึ้น"
          value={chosen}
          options={offered.map((value) => ({ value, ...CHOICE[value] }))}
          onChange={setChosen}
        />
      )}
      {change === 'moved_out' && <MovedOutForm handle={handle} />}
      {change === 'set_inactive' && <InactiveForm handle={handle} person={person} />}
      {change === 'registered_in_error' && (
        <ErrorMarkForm
          handle={handle}
          reversal={false}
          deceased={person.vitalStatus === 'deceased'}
        />
      )}
    </div>
  );
}

/** Moved Out ends nothing in the registry by itself: what should end is confirmed item by item afterwards. */
function MovedOutForm({ handle }: { handle: string }) {
  return (
    <DatedStatusForm
      handle={handle}
      dayLabel="วันที่ย้ายออก"
      saveLabel="บันทึกการย้ายออก"
      save={({ on, reason }) => recordMovedOut(handle, { movedOutOn: on, reason })}
      saved="movedOut"
      does={[
        'ชื่อนี้จะหายจากรายชื่อคนในความดูแล แต่ยังค้นหาเจอ',
        'ข้อมูลในทะเบียนยังไม่สิ้นสุดตอนบันทึก หน้าบุคคลจะแสดงรายการที่ควรสิ้นสุดให้คุณตรวจทีละรายการ',
      ]}
    />
  );
}

function InactiveForm({ handle, person }: { handle: string; person: PersonView }) {
  const { current, earlier } = person.memberships;
  const standing = [
    current.length > 0 &&
      `ยังอยู่ในกลุ่ม${current.map(({ vulnerabilityGroup }) => DEPENDENCY_LEVEL_LABEL[vulnerabilityGroup]).join(', ')} กลุ่มนี้จะสิ้นสุดเมื่อผลประเมิน ADL ครั้งใหม่ไม่เข้าเกณฑ์`,
    person.temporaryReasonStands && 'ยังมีเหตุผลชั่วคราวจากโมดูลอื่น ซึ่งจะสิ้นสุดเมื่อโมดูลนั้นบันทึกว่าจบแล้ว',
  ].filter((reason) => reason !== false);
  if (standing.length > 0) {
    return (
      <div className="space-y-5">
        <div
          role="status"
          className="space-y-1 rounded-xl border border-line bg-card p-4 text-pretty"
        >
          <p className="font-semibold">
            ตั้งเป็น “{REGISTRATION_STATUS_LABEL.inactive}” ยังไม่ได้ เพราะคนนี้
          </p>
          <ul className="list-disc space-y-1 pl-5">
            {standing.map((reason) => (
              <li key={reason}>{reason}</li>
            ))}
          </ul>
          {current.length > 0 && (
            <Link to={`/person/adl-assessment#${handle}`} className={smallLinkClass}>
              บันทึกการประเมิน ADL ใหม่
            </Link>
          )}
        </div>
        <StatusFormActions handle={handle} />
      </div>
    );
  }
  const ends = earlier.map(({ to }) => to).sort();
  const lastEnd = ends.at(-1);
  return (
    <DatedStatusForm
      handle={handle}
      dayLabel="พักทะเบียนตั้งแต่วันที่"
      saveLabel="บันทึกการพักทะเบียน"
      save={({ on, reason }) => setInactive(handle, { inactiveFrom: on, reason })}
      saved="setInactive"
      notBefore={lastEnd === undefined ? undefined : { day: lastEnd, what: 'กลุ่มเปราะบางสิ้นสุด' }}
      does={['ชื่อนี้จะหายจากรายชื่อคนในความดูแล แต่ยังค้นหาเจอ', 'ข้อมูลอื่นในทะเบียนไม่เปลี่ยน']}
    />
  );
}

const fieldId = (field: StatusField) => `status-${field}`;

/** A change of status that says from when and why, with what it does said before it is saved. */
function DatedStatusForm({
  handle,
  dayLabel,
  saveLabel,
  save,
  saved,
  notBefore,
  does,
}: {
  handle: string;
  dayLabel: string;
  saveLabel: string;
  save: (change: { on: string; reason: string }) => Promise<unknown>;
  saved: 'movedOut' | 'setInactive';
  notBefore?: { day: string; what: string } | undefined;
  does: readonly string[];
}) {
  const [draft, setDraft] = useState<StatusDraft>(() => emptyStatusDraft(Date.now()));
  // Today as the form opened: a change is never dated after it.
  const [today] = useState(() => thaiCalendarDateAt(Date.now()));
  const [attempts, setAttempts] = useState(0);
  const summary = useRef<HTMLDivElement>(null);
  const { failure, ...saving } = useStatusSave(handle, { save, saved: { kind: saved } });
  const checked = statusChangeOf(draft, { today, notBefore });
  const problems = attempts > 0 && 'problems' in checked ? checked.problems : [];
  const errorOf = (field: StatusField) => problems.find((item) => item.field === field)?.message;

  useEffect(() => {
    if (attempts > 0) summary.current?.focus();
  }, [attempts]);

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    saving.reset();
    if ('problems' in checked) setAttempts((count) => count + 1);
    else saving.mutate(checked);
  };
  return (
    <form noValidate onSubmit={onSubmit} className="space-y-5">
      <DateFields
        id={fieldId('on')}
        legend={dayLabel}
        value={draft.on}
        error={errorOf('on')}
        onChange={(on) => setDraft((current) => ({ ...current, on }))}
      />
      <ReasonField
        id={fieldId('reason')}
        value={draft.reason}
        error={errorOf('reason')}
        onChange={(reason) => setDraft((current) => ({ ...current, reason }))}
      />
      <div className="space-y-1 text-sm text-pretty text-mute">
        {does.map((line) => (
          <p key={line}>{line}</p>
        ))}
      </div>
      {problems.length > 0 && (
        <ErrorSummary
          ref={summary}
          problems={problems}
          labels={{ on: dayLabel, reason: 'เหตุผล' }}
          idOf={fieldId}
        />
      )}
      {failure && (
        <SaveFailure failure={failure} reasons={STATUS_REFUSAL} whenUnsure={LOOK_AT_STATUS} />
      )}
      <StatusFormActions handle={handle}>
        <SaveButton
          label={saveLabel}
          saving={saving.isPending}
          className={`${registryPrimaryButtonClass} max-sm:w-full`}
        />
      </StatusFormActions>
    </form>
  );
}
