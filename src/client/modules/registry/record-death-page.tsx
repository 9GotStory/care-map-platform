import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import {
  irreversibleButtonClass,
  registryPrimaryButtonClass,
} from '@/components/shell/form-controls';
import { DateFields, ErrorSummary } from '@/components/shell/form-fields';
import { PageReadState } from '@/components/shell/page-read-state';
import { pageTitleClass, smallLinkClass } from '@/components/shell/page-style';
import { SaveButton } from '@/components/shell/save-button';
import { SaveFailure } from '@/components/shell/save-failure';
import { failureCode, hasCode } from '@/lib/failure-code';
import type { ErrorCode } from '@shared/schemas/error-code';
import { thaiCalendarDateAt } from '@/lib/thai-date';
import { useDocumentTitle } from '@/lib/use-document-title';
import { usePageRead } from '@/lib/use-page-read';
import { DEATH_SOURCES, type DeathConfirmation } from '@shared/schemas/death';
import { CannotOpen } from './cannot-open';
import { Choice } from './choice';
import { DeathConsequencesList } from './death-consequences';
import {
  DEATH_FIELD_LABEL,
  deathOf,
  emptyDeath,
  type DeathDraft,
  type DeathField,
} from './death-draft';
import { DEATH_REFUSAL, DEATH_SOURCE_LABEL } from './death-labels';
import {
  confirmDeath,
  deathConsequencesQueryOptions,
  PEOPLE_KEY,
  personQueryOptions,
  reportDeath,
  usePersonReread,
  type PersonView,
} from './people-queries';
import { savedState } from './saved-state';

const fieldId = (field: DeathField) => `death-${field}`;

/** What a confirmation is told when the death was confirmed already, perhaps by its own first try. */
const SAVED_ALREADY: ReadonlySet<ErrorCode> = new Set(['PERSON_NOT_FOUND', 'PERSON_DECEASED']);

const SOURCES = DEATH_SOURCES.map((value) => ({ value, label: DEATH_SOURCE_LABEL[value] }));

/**
 * Recording a death (#21; #1 stories 112, 113): an unconfirmed report, which ends nothing, or
 * a confirmed death, whose consequences are told first. One page for both, so the question of
 * which it is comes before anything else. The handle travels in the fragment, as on the person page.
 */
export function RecordDeathPage() {
  useDocumentTitle('บันทึกการเสียชีวิต');
  const handle = useLocation().hash.slice(1);
  const person = useQuery({ ...personQueryOptions(handle), enabled: handle !== '' });
  const read = usePageRead(person);
  const code = failureCode(read.failure);

  if (handle === '' || code === 'PERSON_NOT_FOUND' || code === 'FORBIDDEN') {
    return (
      <CannotOpen
        title="เปิดหน้านี้ไม่ได้"
        reason="การบันทึกการเสียชีวิตเริ่มได้จากหน้าบุคคลของคนในความรับผิดชอบของคุณเท่านั้น"
      />
    );
  }
  return (
    <section className="max-w-2xl space-y-5">
      <div className="space-y-1">
        <Link to={`/person#${handle}`} className={smallLinkClass}>
          ‹ หน้าบุคคล
        </Link>
        <h1 className={pageTitleClass}>บันทึกการเสียชีวิต</h1>
        {person.data && <p className="font-semibold break-words">{person.data.fullName}</p>}
      </div>
      {read.status !== 'ready' || person.data === undefined ? (
        <PageReadState read={read} title="โหลดหน้าบุคคลไม่สำเร็จ" />
      ) : person.data.vitalStatus === 'deceased' ? (
        <p>คนนี้ยืนยันการเสียชีวิตไปแล้ว</p>
      ) : (
        <DeathForm handle={handle} person={person.data} />
      )}
    </section>
  );
}

function DeathForm({ handle, person }: { handle: string; person: PersonView }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const reread = usePersonReread(handle);
  // As the form opened: a report a colleague makes meanwhile never takes the question away.
  const [reported] = useState(person.vitalStatus === 'unknown');
  const [draft, setDraft] = useState<DeathDraft>(() => emptyDeath(Date.now(), reported));
  // Today as the form opened: a death is never dated after it.
  const [today] = useState(() => thaiCalendarDateAt(Date.now()));
  const [attempts, setAttempts] = useState(0);
  const summary = useRef<HTMLDivElement>(null);
  const confirms = draft.certainty === 'confirmed';
  const consequences = useQuery({ ...deathConsequencesQueryOptions(handle), enabled: confirms });
  const consequencesRead = usePageRead(consequences);
  const shown = confirms && consequencesRead.status === 'ready' ? consequences.data : undefined;

  const endsAccess = shown?.consequences.endsYourAccess === true;
  // A confirmation that got no answer, which may have been saved.
  const [unanswered, setUnanswered] = useState<Error | null>(null);

  const report = useMutation({
    mutationFn: (input: Parameters<typeof reportDeath>[1]) => reportDeath(handle, input),
    onSuccess: async () => {
      await reread();
      void navigate(`/person#${handle}`, {
        replace: true,
        state: savedState({ kind: 'deathReported' }),
      });
    },
  });
  const confirm = useMutation({
    mutationFn: (input: DeathConfirmation) => confirmDeath(handle, input),
    onSuccess: async () => {
      const state = savedState({ kind: 'deathConfirmed' });
      if (endsAccess) {
        // Their page is no longer this reader's to open, so it is left rather than read again,
        // for a list read afresh: one kept from before would still name them.
        queryClient.removeQueries({ queryKey: PEOPLE_KEY });
        void navigate('/people', { replace: true, state });
        return;
      }
      await reread();
      void navigate(`/person#${handle}`, { replace: true, state });
    },
    onError: async (failure) => {
      if (failureCode(failure) === undefined) setUnanswered(failure);
      // What would end is shown as it is now before anyone confirms again.
      if (failureCode(failure) === 'CONSEQUENCES_CHANGED') await consequences.refetch();
    },
  });
  const saving = report.isPending || confirm.isPending;
  const failure = report.error ?? confirm.error;
  // Tried again, what only a saved death explains is no proof that nothing was saved.
  const perhapsSaved =
    unanswered !== null && hasCode(failure, SAVED_ALREADY) ? unanswered : failure;

  const checked = deathOf(draft, today);
  const problems = attempts > 0 && 'problems' in checked ? checked.problems : [];
  const errorOf = (field: DeathField) => problems.find((item) => item.field === field)?.message;
  const change = (changed: Partial<DeathDraft>) =>
    setDraft((current) => ({ ...current, ...changed }));

  useEffect(() => {
    if (attempts > 0) summary.current?.focus();
  }, [attempts]);

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    report.reset();
    confirm.reset();
    if ('problems' in checked) {
      setAttempts((count) => count + 1);
    } else if ('report' in checked) {
      report.mutate(checked.report);
    } else if (shown) {
      confirm.mutate({ ...checked.confirmation, seen: shown.seen });
    }
  };

  return (
    <form noValidate onSubmit={onSubmit} className="space-y-5">
      {!reported && (
        <Choice
          id={fieldId('certainty')}
          name="certainty"
          legend={DEATH_FIELD_LABEL.certainty}
          value={draft.certainty}
          options={[
            {
              value: 'reported',
              label: 'เป็นข่าว ยังไม่ยืนยัน',
              hint: 'สถานะการมีชีวิตจะเป็น “ไม่ทราบ” และไม่มีอะไรสิ้นสุด',
            },
            {
              value: 'confirmed',
              label: 'ยืนยันแล้ว',
              hint: 'การดูแลที่มีอยู่จะสิ้นสุด ดูรายการก่อนยืนยัน',
            },
          ]}
          error={errorOf('certainty')}
          onChange={(certainty) => {
            report.reset();
            confirm.reset();
            setAttempts(0);
            change({ certainty });
          }}
        />
      )}
      {confirms && (
        <DateFields
          id={fieldId('diedOn')}
          legend={DEATH_FIELD_LABEL.diedOn}
          value={draft.diedOn}
          error={errorOf('diedOn')}
          onChange={(diedOn) => change({ diedOn })}
        />
      )}
      {draft.certainty !== '' && (
        <Choice
          id={fieldId('source')}
          name="source"
          legend={DEATH_FIELD_LABEL.source}
          value={draft.source}
          options={SOURCES}
          error={errorOf('source')}
          onChange={(source) => change({ source })}
        />
      )}
      {shown ? (
        <DeathConsequencesList consequences={shown.consequences} />
      ) : (
        confirms && (
          <PageReadState
            read={consequencesRead}
            title="โหลดรายการที่จะสิ้นสุดไม่สำเร็จ"
            refusals={DEATH_REFUSAL}
          />
        )
      )}

      {problems.length > 0 && (
        <ErrorSummary ref={summary} problems={problems} labels={DEATH_FIELD_LABEL} idOf={fieldId} />
      )}
      {failure && (
        <SaveFailure
          failure={perhapsSaved}
          reasons={DEATH_REFUSAL}
          whenUnsure={
            confirms && endsAccess
              ? 'ถ้าไม่มีชื่อคนนี้ในคนในความดูแลแล้ว แปลว่าบันทึกแล้ว ถ้ายังมี ให้บันทึกอีกครั้ง'
              : 'เปิดหน้าบุคคลเพื่อดูสถานะการมีชีวิตก่อนบันทึกอีกครั้ง'
          }
        />
      )}
      <div className="flex flex-wrap items-center gap-4 max-sm:flex-col max-sm:items-stretch">
        {!confirms && (
          <SaveButton
            label="บันทึกข่าว"
            saving={saving}
            className={`${registryPrimaryButtonClass} max-sm:w-full`}
          />
        )}
        <Link to={`/person#${handle}`} className={`${smallLinkClass} justify-center`}>
          ยกเลิก
        </Link>
        {/* Nothing can be confirmed before what it ends is on the page. */}
        {shown && (
          <>
            {/* It cannot simply be taken back, so it stands last, behind a line (DESIGN.md). */}
            <span
              aria-hidden="true"
              className="mx-1.5 h-[30px] w-px bg-line max-sm:mx-0 max-sm:h-px max-sm:w-full"
            />
            <SaveButton
              label="ยืนยันการเสียชีวิต"
              saving={saving}
              className={`${irreversibleButtonClass} max-sm:w-full`}
            />
          </>
        )}
      </div>
    </form>
  );
}
