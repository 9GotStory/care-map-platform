import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { registryPrimaryButtonClass } from '@/components/shell/form-controls';
import { ErrorSummary, Part } from '@/components/shell/form-fields';
import { PageReadState } from '@/components/shell/page-read-state';
import { pageTitleClass, smallLinkClass } from '@/components/shell/page-style';
import { SaveButton } from '@/components/shell/save-button';
import { SaveFailure } from '@/components/shell/save-failure';
import { dateOf } from '@/lib/date-draft';
import { failureCode } from '@/lib/failure-code';
import { thaiCalendarDateAt, thaiDate } from '@/lib/thai-date';
import { useDocumentTitle } from '@/lib/use-document-title';
import { usePageRead } from '@/lib/use-page-read';
import { CURRENT_ADL_CRITERIA } from '@shared/modules/adl-criteria';
import type { RecordAdlAssessment } from '@shared/schemas/adl';
import { AdlFields } from './adl-fields';
import {
  ADL_FIELD_LABEL,
  adlAssessmentOf,
  adlConsequenceOf,
  emptyAdlDraft,
  groupChangesText,
  levelOfDraft,
  type AdlDraft,
  type AdlField,
} from './adl-draft';
import { CannotOpen } from './cannot-open';
import { ADL_RECORD_REFUSAL, DEPENDENCY_LEVEL_LABEL } from './people-labels';
import {
  PEOPLE_KEY,
  personQueryOptions,
  recordAdlAssessment,
  type PersonView,
} from './people-queries';
import { whyClosed } from './record-state';
import { savedState } from './saved-state';

const fieldId = (field: AdlField) => `adl-${field}`;

/**
 * Recording a new ADL Assessment (#15; ADR-0005): a changed condition is a new
 * assessment, never an edited score. The Dependency Level is worked out from the
 * score and the memberships follow it; both are said before saving. The handle
 * travels in the fragment, as on the person page.
 */
export function RecordAdlPage() {
  useDocumentTitle('บันทึกการประเมิน ADL');
  const location = useLocation();
  const handle = location.hash.slice(1);
  const person = useQuery({ ...personQueryOptions(handle), enabled: handle !== '' });
  const read = usePageRead(person);
  const code = failureCode(read.failure);

  if (handle === '' || code === 'PERSON_NOT_FOUND' || code === 'FORBIDDEN') {
    return (
      <CannotOpen
        title="เปิดหน้านี้ไม่ได้"
        reason="การบันทึกการประเมิน ADL เริ่มได้จากหน้าบุคคลของคนในความรับผิดชอบของคุณเท่านั้น"
      />
    );
  }
  return (
    <section className="max-w-2xl space-y-5">
      <div className="space-y-1">
        <Link to={`/person#${handle}`} className={smallLinkClass}>
          ‹ หน้าบุคคล
        </Link>
        <h1 className={pageTitleClass}>บันทึกการประเมิน ADL</h1>
        <p className="text-sm text-pretty text-mute">
          ระดับภาวะพึ่งพิงคิดจากคะแนนเสมอ ถ้าคะแนนที่บันทึกไว้ผิด ให้บันทึกว่าผิดพลาดแล้วบันทึกครั้งใหม่
        </p>
      </div>
      {read.status !== 'ready' || person.data === undefined ? (
        <PageReadState read={read} title="โหลดหน้าบุคคลไม่สำเร็จ" />
      ) : whyClosed(person.data) ? (
        <p>{whyClosed(person.data)}</p>
      ) : (
        <AdlForm handle={handle} person={person.data} />
      )}
    </section>
  );
}

function AdlForm({ handle, person }: { handle: string; person: PersonView }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<AdlDraft>(() => emptyAdlDraft(Date.now()));
  // Today as the form opened: an assessment is never dated after it.
  const [today] = useState(() => thaiCalendarDateAt(Date.now()));
  const [attempts, setAttempts] = useState(0);
  const summary = useRef<HTMLDivElement>(null);
  const record = useMutation({
    mutationFn: (assessment: RecordAdlAssessment) => recordAdlAssessment(handle, assessment),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: personQueryOptions(handle).queryKey });
      await queryClient.invalidateQueries({ queryKey: PEOPLE_KEY });
      // Replace the form in history, so going back never offers the same assessment again.
      void navigate(`/person#${handle}`, {
        replace: true,
        state: savedState({ kind: 'assessed' }),
      });
    },
  });
  const checked = adlAssessmentOf(draft, today);
  const problems = attempts > 0 && 'problems' in checked ? checked.problems : [];
  const errorOf = (field: AdlField) => problems.find((item) => item.field === field)?.message;

  useEffect(() => {
    if (attempts > 0) summary.current?.focus();
  }, [attempts]);

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    record.reset();
    if ('problems' in checked) {
      setAttempts((count) => count + 1);
      return;
    }
    record.mutate(checked.assessment);
  };

  return (
    <form noValidate onSubmit={onSubmit} className="space-y-5">
      <Part title="การประเมิน">
        <p className="font-semibold">{person.fullName}</p>
        <AdlFields
          idOf={fieldId}
          draft={draft}
          errorOf={errorOf}
          onChange={(change) => setDraft((current) => ({ ...current, ...change }))}
        />
        <AdlOutcome draft={draft} person={person} />
      </Part>
      {problems.length > 0 && (
        <ErrorSummary ref={summary} problems={problems} labels={ADL_FIELD_LABEL} idOf={fieldId} />
      )}
      {record.isError && <SaveFailure failure={record.error} reasons={ADL_RECORD_REFUSAL} />}
      <div className="flex flex-wrap items-center gap-4 max-sm:flex-col max-sm:items-stretch">
        <SaveButton
          label="บันทึกการประเมิน"
          saving={record.isPending}
          className={`${registryPrimaryButtonClass} max-sm:w-full`}
        />
        <Link to={`/person#${handle}`} className={`${smallLinkClass} justify-center`}>
          ยกเลิก
        </Link>
      </div>
    </form>
  );
}

/** The level the score gives and what saving would change, said before saving. */
function AdlOutcome({ draft, person }: { draft: AdlDraft; person: PersonView }) {
  const level = levelOfDraft(draft);
  if (level === undefined) return null;
  const carried = dateOf(draft.carriedOutOn);
  const consequence = adlConsequenceOf(
    level,
    'date' in carried ? carried.date : undefined,
    person.adl.state === 'assessed' ? person.adl : null,
    person.memberships.current.map((membership) => membership.vulnerabilityGroup),
  );
  const changes = consequence.kind === 'changes' ? groupChangesText(consequence) : '';
  return (
    <div role="status" className="space-y-1">
      <p>
        ผลการประเมิน: <strong className="font-bold">{DEPENDENCY_LEVEL_LABEL[level]}</strong>
        {CURRENT_ADL_CRITERIA.provisional && ' (เกณฑ์ชั่วคราว ยังไม่ได้รับรอง)'}
      </p>
      <p className="text-sm text-pretty tabular-nums">
        {consequence.kind === 'joins-history'
          ? `ประเมินก่อนครั้งปัจจุบัน (${thaiDate(consequence.currentOn)}) จึงเข้าประวัติ ไม่เปลี่ยนระดับและกลุ่มเปราะบาง`
          : changes
            ? `เมื่อบันทึก: ${changes}`
            : 'เมื่อบันทึก: กลุ่มเปราะบางไม่เปลี่ยน'}
      </p>
    </div>
  );
}
