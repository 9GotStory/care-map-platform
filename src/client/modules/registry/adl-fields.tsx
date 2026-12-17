import { controlClass } from '@/components/shell/form-controls';
import { DateFields, Field, invalidControl } from '@/components/shell/form-fields';
import { ADL_DATA_SOURCES } from '@shared/schemas/adl';
import { ADL_FIELD_LABEL, type AdlDraft, type AdlField } from './adl-draft';
import { Choice } from './choice';
import { ADL_DATA_SOURCE_LABEL } from './people-labels';

/** An ADL Assessment as it is recorded (#15): the score, the day, who assessed and where from. */
export function AdlFields({
  idOf,
  draft,
  errorOf,
  onChange,
}: {
  idOf: (field: AdlField) => string;
  draft: AdlDraft;
  errorOf: (field: AdlField) => string | undefined;
  onChange: (change: Partial<AdlDraft>) => void;
}) {
  return (
    <>
      <Field id={idOf('score')} label={ADL_FIELD_LABEL.score} error={errorOf('score')} narrow>
        {(control) => (
          <span className="flex items-center gap-2">
            <input
              {...control}
              inputMode="numeric"
              autoComplete="off"
              maxLength={2}
              className={`${controlClass} ${invalidControl} w-20 tabular-nums`}
              value={draft.score}
              onChange={(event) => onChange({ score: event.target.value })}
            />
            <span className="text-mute tabular-nums">/20</span>
          </span>
        )}
      </Field>
      <DateFields
        id={idOf('carriedOutOn')}
        legend={ADL_FIELD_LABEL.carriedOutOn}
        value={draft.carriedOutOn}
        error={errorOf('carriedOutOn')}
        onChange={(date) => onChange({ carriedOutOn: date })}
      />
      <Choice
        id={idOf('assessorKind')}
        legend={ADL_FIELD_LABEL.assessorKind}
        name="adl-assessor"
        value={draft.assessorKind}
        options={[
          { value: 'account', label: 'ฉันเป็นผู้ประเมิน' },
          { value: 'named', label: 'ผู้อื่น (ระบุชื่อ)' },
        ]}
        onChange={(kind) => onChange({ assessorKind: kind })}
      />
      {draft.assessorKind === 'named' && (
        <Field
          id={idOf('assessorName')}
          label={ADL_FIELD_LABEL.assessorName}
          error={errorOf('assessorName')}
        >
          {(control) => (
            <input
              {...control}
              autoComplete="off"
              className={`${controlClass} ${invalidControl}`}
              value={draft.assessorName}
              onChange={(event) => onChange({ assessorName: event.target.value })}
            />
          )}
        </Field>
      )}
      <Choice
        id={idOf('dataSource')}
        legend={ADL_FIELD_LABEL.dataSource}
        name="adl-data-source"
        value={draft.dataSource}
        options={ADL_DATA_SOURCES.map((value) => ({
          value,
          label: ADL_DATA_SOURCE_LABEL[value],
        }))}
        error={errorOf('dataSource')}
        onChange={(source) => onChange({ dataSource: source })}
      />
    </>
  );
}
