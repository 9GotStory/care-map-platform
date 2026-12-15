import { MAX_EPISODE_NAME_LENGTH, type ConfirmEpisode } from '@shared/schemas/pm25-episode';
import {
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
  type Ref,
} from 'react';
import { NotRecorded } from '@/components/shell/data-quality-tag';
import { wiring } from '@/components/shell/field-wiring';
import {
  checkboxClass,
  controlClass,
  pm25PrimaryButtonClass,
  secondaryButtonClass,
} from '@/components/shell/form-controls';
import { ErrorSummary, Field, invalidControl } from '@/components/shell/form-fields';
import { SaveButton } from '@/components/shell/save-button';
import { NOT_ENTERED } from '@/lib/date-draft';
import type { Episode } from './episode-queries';

type Subdistrict = NonNullable<Episode['decision']>['subdistricts'][number];

/** The confirmation as entered so far. */
export interface ConfirmDraft {
  name: string;
  chosen: ReadonlySet<string>;
}

const FIELD_LABEL = { name: 'ชื่อเหตุการณ์', area: 'พื้นที่' } as const;
type ConfirmField = keyof typeof FIELD_LABEL;
interface ConfirmProblem {
  field: ConfirmField;
  message: string;
}

/** Confirming a proposal with its name and area (Spec #3 story 17), or turning to dismiss it. */
export function ConfirmForm({
  draft,
  setDraft,
  subdistricts,
  saving,
  failure,
  clearFailure,
  onConfirm,
  onDismiss,
  dismissButton,
}: {
  draft: ConfirmDraft;
  setDraft: (draft: ConfirmDraft) => void;
  /** Every subdistrict the area may hold. */
  subdistricts: readonly Subdistrict[];
  saving: boolean;
  failure: ReactNode;
  clearFailure: () => void;
  onConfirm: (confirmation: ConfirmEpisode) => void;
  onDismiss: () => void;
  dismissButton: Ref<HTMLButtonElement>;
}) {
  const id = useId();
  const idOf = (field: ConfirmField) => `${id}-${field}`;
  const [problems, setProblems] = useState<readonly ConfirmProblem[]>([]);
  const [attempts, setAttempts] = useState(0);
  const summary = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (attempts > 0) summary.current?.focus();
  }, [attempts]);

  const errorOf = (field: ConfirmField) => problems.find((item) => item.field === field)?.message;
  const change = (changed: Partial<ConfirmDraft>) => {
    setDraft({ ...draft, ...changed });
    // What was wrong is said again on the next try, never of what is being corrected.
    setProblems([]);
  };
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    clearFailure();
    const name = draft.name.trim();
    const found: ConfirmProblem[] = [];
    if (name === '') found.push({ field: 'name', message: NOT_ENTERED });
    if (draft.chosen.size === 0) found.push({ field: 'area', message: 'ยังไม่ได้เลือก' });
    setProblems(found);
    if (found.length > 0) setAttempts((count) => count + 1);
    else onConfirm({ name, subdistrictCodes: [...draft.chosen].sort() });
  };

  return (
    <form
      noValidate
      onSubmit={onSubmit}
      aria-labelledby={`${id}-title`}
      className="space-y-4 rounded-xl border border-line bg-card p-4"
    >
      <h2 id={`${id}-title`} className="text-title font-bold">
        ตัดสินข้อเสนอนี้
      </h2>
      <Field id={idOf('name')} label={FIELD_LABEL.name} error={errorOf('name')}>
        {(control) => (
          <input
            {...control}
            maxLength={MAX_EPISODE_NAME_LENGTH}
            autoComplete="off"
            className={`${controlClass} ${invalidControl}`}
            value={draft.name}
            onChange={(event) => change({ name: event.target.value })}
          />
        )}
      </Field>
      <SubdistrictChoices
        id={idOf('area')}
        subdistricts={subdistricts}
        chosen={draft.chosen}
        error={errorOf('area')}
        onChange={(chosen) => change({ chosen })}
      />
      {problems.length > 0 && (
        <ErrorSummary
          ref={summary}
          cannot="ยืนยัน"
          problems={problems}
          labels={FIELD_LABEL}
          idOf={idOf}
        />
      )}
      {failure}
      <div className="flex flex-wrap items-center gap-3 max-sm:flex-col max-sm:items-stretch">
        <SaveButton
          label="ยืนยันเหตุการณ์"
          saving={saving}
          className={`${pm25PrimaryButtonClass} max-sm:w-full`}
        />
        {/* Set apart, as DESIGN.md sets an action that cannot be undone. */}
        <span aria-hidden="true" className="mx-2.5 h-[30px] w-px bg-line max-sm:hidden" />
        <button
          ref={dismissButton}
          type="button"
          disabled={saving}
          onClick={onDismiss}
          className={`${secondaryButtonClass} max-sm:w-full`}
        >
          ไม่ยืนยัน…
        </button>
      </div>
    </form>
  );
}

/** The episode's area: whole subdistricts, the proposed ones ticked to begin with. */
function SubdistrictChoices({
  id,
  subdistricts,
  chosen,
  error,
  onChange,
}: {
  id: string;
  subdistricts: readonly Subdistrict[];
  chosen: ReadonlySet<string>;
  error?: string;
  onChange: (chosen: ReadonlySet<string>) => void;
}) {
  const { control, message } = wiring(id, error);
  return (
    <fieldset id={id} aria-describedby={control['aria-describedby']} className="space-y-1">
      <legend className="mb-1 text-sm text-mute">{FIELD_LABEL.area}</legend>
      <ul
        className={`grid gap-x-4 rounded-lg border bg-card px-3 py-1 sm:grid-cols-2 ${error ? 'border-[1.5px] border-crit' : 'border-ctl'}`}
      >
        {subdistricts.map(({ code, name }) => (
          <li key={code}>
            <label className="flex min-h-11 items-center gap-2.5 sm:min-h-9">
              <input
                type="checkbox"
                checked={chosen.has(code)}
                onChange={(event) => {
                  const next = new Set(chosen);
                  if (event.target.checked) next.add(code);
                  else next.delete(code);
                  onChange(next);
                }}
                className={checkboxClass}
              />
              <span>
                {name === null ? (
                  <>
                    {code} <NotRecorded>ยังไม่บันทึกชื่อตำบล</NotRecorded>
                  </>
                ) : (
                  `ต.${name}`
                )}
              </span>
            </label>
          </li>
        ))}
      </ul>
      {message}
    </fieldset>
  );
}
