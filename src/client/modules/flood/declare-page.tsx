import { FLOOD_MODULE, FLOOD_SECTION_PATH } from '@shared/modules/flood';
import { MAX_EVENT_NAME_LENGTH } from '@shared/schemas/flood-event';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { controlClass, focusRing, primaryButtonClass } from '@/components/shell/form-controls';
import { DateFields, ErrorSummary, Field, invalidControl } from '@/components/shell/form-fields';
import { LOADING } from '@/components/shell/loading-placeholder';
import { PageReadState } from '@/components/shell/page-read-state';
import { pageTitleClass, smallLinkClass } from '@/components/shell/page-style';
import { SaveButton } from '@/components/shell/save-button';
import { SaveFailure } from '@/components/shell/save-failure';
import { openEventsQueryOptions } from '@/features/open-events/queries';
import { saveOutcomeOf } from '@/lib/failure-code';
import { useDocumentTitle } from '@/lib/use-document-title';
import { usePageRead } from '@/lib/use-page-read';
import { AreaPicker } from './area-picker';
import {
  areaOf,
  declarationOf,
  DECLARE_FIELD_LABEL,
  emptyDeclaration,
  type DeclareDraft,
  type DeclareField,
  type DeclareProblem,
} from './declare-draft';
import { DECLARE_REFUSAL, reasonsFor } from './flood-labels';
import type { DeclaredState } from './flood-page';
import {
  areaOptionsQueryOptions,
  declareFloodEvent,
  floodEventsQueryOptions,
  previewArea,
  type AreaSubdistrict,
} from './flood-queries';
import { PreviewCounts } from './preview-counts';

const fieldId = (field: DeclareField) => `declare-${field}`;

/** Declaring a Flood Event (Spec #2 stories 1–5): what, since when, where, and what is there. */
export function DeclarePage() {
  useDocumentTitle('ประกาศเหตุการณ์น้ำท่วม');
  const options = useQuery(areaOptionsQueryOptions);
  const read = usePageRead(options);
  return (
    <section className="max-w-2xl space-y-5">
      <div className="space-y-1">
        <Link to={FLOOD_SECTION_PATH} className={smallLinkClass}>
          ‹ {FLOOD_MODULE.displayName}
        </Link>
        <h1 className={pageTitleClass}>ประกาศเหตุการณ์น้ำท่วม</h1>
      </div>
      {read.status === 'ready' && options.data ? (
        <DeclareForm subdistricts={options.data.subdistricts} />
      ) : (
        <PageReadState read={read} title="โหลดแบบฟอร์มประกาศไม่สำเร็จ" refusals={DECLARE_REFUSAL} />
      )}
    </section>
  );
}

function DeclareForm({ subdistricts }: { subdistricts: readonly AreaSubdistrict[] }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<DeclareDraft>(() => emptyDeclaration(Date.now()));
  const [problems, setProblems] = useState<readonly DeclareProblem[]>([]);
  const [attempts, setAttempts] = useState(0);
  const summary = useRef<HTMLDivElement>(null);
  const preview = useMutation({ mutationFn: previewArea });
  const declare = useMutation({
    mutationFn: declareFloodEvent,
    onSuccess: async (_answer, { name }) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: floodEventsQueryOptions.queryKey }),
        queryClient.invalidateQueries({ queryKey: openEventsQueryOptions.queryKey }),
      ]);
      // Replace the form in history, so going back never offers the same declaration again.
      const state: DeclaredState = { declared: name };
      void navigate(FLOOD_SECTION_PATH, { replace: true, state });
    },
  });

  useEffect(() => {
    if (attempts > 0) summary.current?.focus();
  }, [attempts]);

  const area = areaOf(subdistricts, draft.villages);
  // A preview speaks only for the area it was made of: another area asks for another.
  const ofThisArea = JSON.stringify(preview.variables) === JSON.stringify(area);
  const previewed = preview.isSuccess && ofThisArea ? preview.data : undefined;

  // What would be declared as the form stands, restated beside the button that declares it;
  // whether the start is too late is asked of the clock only when a button is pressed.
  const current = declarationOf(draft, area, Infinity);

  const change = (changed: Partial<DeclareDraft>) => {
    setDraft((current) => ({ ...current, ...changed }));
    // What was wrong is said again on the next try, never of what is being corrected.
    setProblems([]);
  };
  const stopAt = (found: readonly DeclareProblem[]) => {
    setProblems(found);
    setAttempts((count) => count + 1);
  };
  const errorOf = (field: DeclareField) => problems.find((item) => item.field === field)?.message;

  // One button at a time: the preview, then, once it is of this area, the declaration.
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    declare.reset();
    // Everything is checked at the first press, so nothing missing turns up at the last.
    const checked = declarationOf(draft, area, Date.now());
    if ('problems' in checked) return stopAt(checked.problems);
    setProblems([]);
    if (previewed) declare.mutate(checked.declaration);
    else if (!preview.isPending) preview.mutate(checked.declaration.area);
  };

  return (
    <form
      noValidate
      onSubmit={onSubmit}
      // Enter in a field may ask for the preview, but only the button declares.
      onKeyDown={(event) => {
        if (previewed && event.key === 'Enter' && event.target instanceof HTMLInputElement) {
          event.preventDefault();
        }
      }}
      className="space-y-5"
    >
      <Field id={fieldId('name')} label={DECLARE_FIELD_LABEL.name} error={errorOf('name')}>
        {(control) => (
          <input
            {...control}
            maxLength={MAX_EVENT_NAME_LENGTH}
            autoComplete="off"
            className={`${controlClass} ${invalidControl}`}
            value={draft.name}
            onChange={(event) => change({ name: event.target.value })}
          />
        )}
      </Field>
      <div className="flex flex-wrap gap-x-3 gap-y-3">
        <DateFields
          id={fieldId('startedOn')}
          legend={DECLARE_FIELD_LABEL.startedOn}
          value={draft.startedOn}
          error={errorOf('startedOn')}
          onChange={(startedOn) => change({ startedOn })}
        />
        {/* Beside the date, level with its fields, which have a second line of labels. */}
        <div className="sm:pt-6">
          <Field
            id={fieldId('startedAt')}
            label={DECLARE_FIELD_LABEL.startedAt}
            error={errorOf('startedAt')}
            narrow
          >
            {(control) => (
              <span className="flex items-center gap-2">
                <input
                  {...control}
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={5}
                  className={`${controlClass} ${invalidControl} w-20 tabular-nums`}
                  value={draft.startedAt}
                  onChange={(event) => change({ startedAt: event.target.value })}
                />
                <span aria-hidden="true" className="text-mute">
                  น.
                </span>
              </span>
            )}
          </Field>
        </div>
      </div>
      <AreaPicker
        id={fieldId('area')}
        subdistricts={subdistricts}
        chosen={draft.villages}
        error={errorOf('area')}
        onChange={(villages) => change({ villages })}
      />
      {previewed && (
        <PreviewCounts
          preview={previewed}
          declaration={'declaration' in current ? current.declaration : undefined}
        />
      )}
      {preview.isError && ofThisArea && (
        <PreviewFailure key={preview.submittedAt} failure={preview.error} />
      )}
      {problems.length > 0 && (
        <ErrorSummary
          ref={summary}
          cannot="ประกาศ"
          problems={problems}
          labels={DECLARE_FIELD_LABEL}
          idOf={fieldId}
        />
      )}
      {declare.isError && (
        <SaveFailure
          key={declare.submittedAt}
          failure={declare.error}
          reasons={reasonsFor(declare.error)}
        />
      )}
      <div className="flex flex-wrap items-center gap-4 max-sm:flex-col max-sm:items-stretch">
        {previewed ? (
          <SaveButton
            label="ยืนยันประกาศ"
            saving={declare.isPending}
            className={`${primaryButtonClass} max-sm:w-full`}
          />
        ) : (
          <PreviewButton reading={preview.isPending && ofThisArea} />
        )}
        <Link to={FLOOD_SECTION_PATH} className={`${smallLinkClass} justify-center`}>
          ยกเลิก
        </Link>
      </div>
    </form>
  );
}

function PreviewButton({ reading }: { reading: boolean }) {
  return (
    <button
      type="submit"
      aria-disabled={reading}
      aria-busy={reading}
      onClick={(event) => {
        if (reading) event.preventDefault();
      }}
      className={`${primaryButtonClass} max-sm:w-full aria-disabled:cursor-not-allowed aria-disabled:border-rule aria-disabled:bg-card aria-disabled:text-mute aria-disabled:hover:bg-card`}
    >
      {reading ? LOADING : 'ดูตัวอย่างพื้นที่'}
    </button>
  );
}

/** A preview that could not be made. Nothing was to be saved, so it is in ink, not red. */
function PreviewFailure({ failure }: { failure: unknown }) {
  const outcome = saveOutcomeOf(failure, reasonsFor(failure));
  const message = useRef<HTMLDivElement>(null);
  // As SaveFailure does: the message takes the focus, so it is read once and on screen.
  useEffect(() => message.current?.focus(), []);
  return (
    <div
      ref={message}
      role="group"
      aria-labelledby="preview-failure"
      tabIndex={-1}
      className={`max-w-xl scroll-my-6 rounded-[8px] border-[1.5px] border-ink bg-card p-4 text-ink ${focusRing}`}
    >
      <p id="preview-failure" className="text-title font-bold">
        ดูตัวอย่างพื้นที่ไม่ได้
      </p>
      <p>{outcome.saved === 'no' ? outcome.reason : 'ไม่ได้รับคำตอบจากระบบ ลองอีกครั้ง'}</p>
    </div>
  );
}
