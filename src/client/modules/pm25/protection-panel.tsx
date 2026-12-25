import { useMutation } from '@tanstack/react-query';
import { useId, useState, type FormEvent } from 'react';
import { controlClass } from '@/components/shell/form-controls';
import { Field, invalidControl } from '@/components/shell/form-fields';
import { MomentFields } from '@/components/shell/moment-fields';
import { RadioRows } from '@/components/shell/radio-rows';
import { SaveFailure } from '@/components/shell/save-failure';
import { failureCode } from '@/lib/failure-code';
import { useOrganizationText } from '@/features/session/district-health-office';
import { Pm25Sheet } from './pm25-sheet';
import { legendClass } from './pm25-style';
import {
  emptyProtectionDraft,
  protectionOf,
  quantityOf,
  type ProtectionDraft,
  type ProtectionField,
  type ProtectionProblems,
  type ProtectionValues,
} from './protection-draft';
import {
  CHECK_FIRST,
  doneText,
  RECORD_PROTECTION_REFUSAL,
  SAVE_AGAIN_UNCHANGED,
  subdistrictText,
} from './protection-labels';
import {
  recordProtectionAction,
  type Protection,
  type ProtectionAction,
} from './protection-queries';
import { useFirstProblem } from '@/components/shell/use-first-problem';

/**
 * Recording one Protection Action (Spec #3 stories 63–68), in a Pm25Sheet: where, what, how much
 * in that measure's unit, and when.
 */
export function ProtectionPanel({
  episodeId,
  confirmedAt,
  offered,
  onSaved,
  onFailed,
  onClose,
}: {
  episodeId: string;
  /** When the episode was confirmed: nothing in it took effect before then. */
  confirmedAt: string;
  offered: Pick<Protection, 'types' | 'subdistricts' | 'recorder'>;
  onSaved: (action: ProtectionAction) => void;
  /** A save failed, though it may have been recorded. */
  onFailed: () => void;
  onClose: () => void;
}) {
  const id = useId();
  const idOf = (field: ProtectionField) => `${id}-${field}`;
  const stopped = useFirstProblem();
  // Named once for the panel: sent again after no answer, it is recorded once.
  const organizationText = useOrganizationText();
  const [action] = useState(() => crypto.randomUUID());
  const [draft, setDraft] = useState(() => emptyProtectionDraft(Date.now()));
  const [problems, setProblems] = useState<ProtectionProblems>({});
  const change = (changed: Partial<ProtectionDraft>) => {
    setDraft((before) => ({ ...before, ...changed }));
    setProblems({});
  };
  const save = useMutation({
    // Without a signal it fails at once and says so, rather than waiting to be sent unseen.
    networkMode: 'always',
    mutationFn: (values: ProtectionValues) =>
      recordProtectionAction(episodeId, { action, ...values }),
    onSuccess: ({ protectionAction }) => onSaved(protectionAction),
    onError: onFailed,
  });
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const made = protectionOf(draft, {
      notBefore: { instant: confirmedAt, what: 'ยืนยันเหตุการณ์' },
      now: Date.now(),
    });
    if ('problems' in made) {
      setProblems(made.problems);
      stopped(event);
      return;
    }
    setProblems({});
    save.mutate(made.values);
  };
  const type = offered.types.find(({ code }) => code === draft.type);
  const subdistrict = offered.subdistricts.find(({ code }) => code === draft.subdistrict);
  const amount = quantityOf(draft.quantity);
  return (
    <Pm25Sheet
      title="บันทึกมาตรการระดับพื้นที่"
      about={
        <p className="text-sm break-words text-mute">
          บันทึกในนาม {organizationText(offered.recorder)}
        </p>
      }
      saving={save.isPending}
      onClose={onClose}
      onSubmit={onSubmit}
      saveDescribedBy={`${id}-about-to`}
    >
      <div className="space-y-4">
        <Field id={idOf('subdistrict')} label="ตำบล" error={problems.subdistrict}>
          {(control) => (
            <select
              {...control}
              className={`${controlClass} ${invalidControl} w-full`}
              value={draft.subdistrict}
              onChange={(event) => change({ subdistrict: event.target.value })}
            >
              <option value="">เลือก</option>
              <SubdistrictOptions
                label="ในพื้นที่เหตุการณ์"
                of={offered.subdistricts.filter(({ inArea }) => inArea)}
              />
              <SubdistrictOptions
                label="ตำบลอื่น"
                of={offered.subdistricts.filter(({ inArea }) => !inArea)}
              />
            </select>
          )}
        </Field>
        <RadioRows
          id={idOf('type')}
          legend="มาตรการ"
          legendClass={legendClass}
          value={draft.type}
          options={offered.types.map(({ code, label }) => ({ value: code, label }))}
          error={problems.type}
          onChange={(chosen) => change({ type: chosen })}
          tone="haze"
          columns={2}
        />
        <Field id={idOf('quantity')} label="จำนวน" error={problems.quantity} narrow>
          {(control) => (
            <span className="flex items-center gap-2">
              <input
                {...control}
                // What it counts, then anything wrong with it.
                aria-describedby={
                  [type && `${idOf('quantity')}-unit`, control['aria-describedby']]
                    .filter(Boolean)
                    .join(' ') || undefined
                }
                inputMode="numeric"
                autoComplete="off"
                className={`${controlClass} ${invalidControl} w-32 text-right tabular-nums`}
                value={draft.quantity}
                onChange={(event) => change({ quantity: event.target.value })}
              />
              <span id={`${idOf('quantity')}-unit`} className="text-mute">
                {type?.unit}
              </span>
            </span>
          )}
        </Field>
        <MomentFields
          ids={{ on: idOf('on'), time: idOf('time') }}
          labels={{ on: 'วันที่ทำจริง', time: 'เวลา' }}
          value={draft.at}
          errors={problems}
          onChange={(at) => change({ at, timed: true })}
        />
      </div>
      {/* A slip of a nought is caught here: nothing can put it right afterwards (care-map#262). */}
      <p id={`${id}-about-to`} className="text-sm text-pretty break-words tabular-nums">
        {type && subdistrict && 'quantity' in amount && (
          <span className="block font-semibold">
            จะบันทึก: {doneText({ ...type, ...amount, subdistrict })}
          </span>
        )}{' '}
        <span className="text-mute">บันทึกแล้วแก้ไขไม่ได้</span>
      </p>
      {save.isError && (
        <SaveFailure
          key={save.submittedAt}
          failure={save.error}
          reasons={RECORD_PROTECTION_REFUSAL}
          whenNotSaved={failureCode(save.error) === 'ACTION_ID_TAKEN' ? CHECK_FIRST : undefined}
          whenUnsure={SAVE_AGAIN_UNCHANGED}
        />
      )}
    </Pm25Sheet>
  );
}

/** Some of the subdistricts to choose from, under what they have in common; none, and it is not there. */
const SubdistrictOptions = ({ label, of }: { label: string; of: Protection['subdistricts'] }) =>
  of.length > 0 && (
    <optgroup label={label}>
      {of.map((subdistrict) => (
        <option key={subdistrict.code} value={subdistrict.code}>
          {subdistrictText(subdistrict)}
        </option>
      ))}
    </optgroup>
  );
