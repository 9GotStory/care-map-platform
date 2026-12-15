import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { controlClass, registryPrimaryButtonClass } from '@/components/shell/form-controls';
import { ErrorSummary, Field, invalidControl, Part } from '@/components/shell/form-fields';
import { LocationText } from '@/components/shell/location-text';
import { SaveButton } from '@/components/shell/save-button';
import type { DwellingCorrection } from '@shared/schemas/person';
import { addressLine } from './address-line';
import {
  changesOf,
  CORRECTION_FIELD_LABEL,
  correctionOf,
  type CorrectionDraft,
  type CorrectionField,
} from './correction-draft';
import { DeviceLocation } from './device-location';
import { VillageFields } from './dwelling-picker';
import type { DwellingView, RegistrationOptions } from './people-queries';
import { DECISION_REASON_MISSING, ReasonField } from './reason-field';

const fieldId = (field: CorrectionField) => `correct-${field}`;

/**
 * The form of a Dwelling Correction: everyone living there, what it becomes, and what
 * that changes. It saves nothing itself; whoever opens it does, for a Person (#17) or to
 * resolve a Data Quality Review item, which takes a reason too (#55).
 */
export function CorrectionForm({
  dwelling,
  options,
  saving,
  failure,
  clearFailure,
  onSubmit: submit,
  reason,
  heading: Heading = 'h2',
  cancel,
}: {
  dwelling: DwellingView;
  options: RegistrationOptions;
  saving: boolean;
  /** Why the last save did not happen, said above the buttons. */
  failure: ReactNode;
  /** Lets the last failure go, once save is pressed again. */
  clearFailure: () => void;
  onSubmit: (correction: DwellingCorrection) => void;
  /** The reason of the decision this correction is, when it is one. */
  reason?: { value: string; onChange: (value: string) => void };
  /** The level of its parts' headings: below the page's title, or below an item's own. */
  heading?: 'h2' | 'h4';
  cancel: ReactNode;
}) {
  const [draft, setDraft] = useState<CorrectionDraft>({
    subdistrictCode: dwelling.subdistrict.code,
    villageCode: dwelling.village.code,
    houseNumber: dwelling.houseNumber,
    deviceLocation: null,
    removeLocation: false,
  });
  const [attempts, setAttempts] = useState(0);
  /** Bumped when a save is pressed with nothing to change, so the summary of changes takes the focus. */
  const [unchangedSaves, setUnchangedSaves] = useState(0);
  const summary = useRef<HTMLDivElement>(null);
  const changesRef = useRef<HTMLElement>(null);
  const changes = changesOf(draft, dwelling, options);
  const affected = dwelling.residents.length + dwelling.othersCount;
  const checked = correctionOf(draft, dwelling.residentsSeen);
  const unmet = [
    ...('problems' in checked ? checked.problems : []),
    ...(reason?.value.trim() === ''
      ? [{ field: 'reason' as const, message: DECISION_REASON_MISSING }]
      : []),
  ];
  const problems = attempts > 0 ? unmet : [];
  const errorOf = (field: CorrectionField) =>
    problems.find((item) => item.field === field)?.message;

  useEffect(() => {
    if (attempts > 0) summary.current?.focus();
  }, [attempts]);

  useEffect(() => {
    if (unchangedSaves > 0) changesRef.current?.focus();
  }, [unchangedSaves]);

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    clearFailure();
    if ('problems' in checked || unmet.length > 0) {
      setAttempts((count) => count + 1);
      return;
    }
    // Nothing to put right: said beside the save, and nothing is sent.
    if (changes.length === 0) {
      setUnchangedSaves((count) => count + 1);
      return;
    }
    submit(checked.correction);
  };

  return (
    <form noValidate onSubmit={onSubmit} className="space-y-5">
      <section
        aria-labelledby="correct-living"
        className="space-y-1.5 rounded-xl border border-line bg-card p-4"
      >
        <Heading id="correct-living" className="text-title font-bold tabular-nums">
          คนที่อยู่บ้านหลังนี้ {affected} คน
        </Heading>
        <ul className="space-y-0.5">
          {dwelling.residents.map((name, index) => (
            // Two residents may share a name; the order is the server's, stable for the page.
            <li key={index}>{name}</li>
          ))}
        </ul>
        {dwelling.othersCount > 0 && (
          <p className="text-sm text-mute tabular-nums">
            และอีก {dwelling.othersCount} คนในความรับผิดชอบของหน่วยอื่น
          </p>
        )}
        <p className="border-t border-line pt-2 text-sm text-pretty">
          ที่บันทึกไว้ตอนนี้: {addressLine(dwelling)}
        </p>
      </section>

      <Part title="แก้เป็น" heading={Heading}>
        <VillageFields
          idPrefix="correct"
          subdistrictCode={draft.subdistrictCode}
          villageCode={draft.villageCode}
          options={options}
          error={errorOf('villageCode')}
          onChange={(place) => setDraft((current) => ({ ...current, ...place }))}
        />
        <Field
          id={fieldId('houseNumber')}
          label={CORRECTION_FIELD_LABEL.houseNumber}
          error={errorOf('houseNumber')}
          narrow
        >
          {(control) => (
            <input
              {...control}
              className={`${controlClass} ${invalidControl} w-32 tabular-nums`}
              value={draft.houseNumber}
              onChange={(event) =>
                setDraft((current) => ({ ...current, houseNumber: event.target.value }))
              }
            />
          )}
        </Field>
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
          <span className="text-mute">พิกัดที่บันทึกไว้:</span>
          <LocationText location={dwelling.location} />
        </p>
        {dwelling.location.state !== 'none' && draft.deviceLocation === null && (
          <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm sm:min-h-0">
            <input
              type="checkbox"
              checked={draft.removeLocation}
              onChange={(event) =>
                setDraft((current) => ({ ...current, removeLocation: event.target.checked }))
              }
              className="size-4 shrink-0 accent-registry"
            />
            พิกัดที่บันทึกไว้ผิด ลบออก
          </label>
        )}
        <DeviceLocation
          value={draft.deviceLocation}
          // A new location replaces the recorded one, so it is no longer removed.
          onChange={(deviceLocation) =>
            setDraft((current) => ({ ...current, deviceLocation, removeLocation: false }))
          }
          legend="พิกัดใหม่ (ไม่บังคับ)"
          without={
            dwelling.location.state === 'none' || draft.removeLocation
              ? 'ไม่มีพิกัดก็บันทึกได้'
              : 'ไม่กดก็ใช้พิกัดที่บันทึกไว้'
          }
        />
      </Part>

      <section
        ref={changesRef}
        tabIndex={-1}
        aria-labelledby="correct-changes"
        className="space-y-1 rounded-xl border border-line bg-card p-4 scroll-mt-4 focus:outline-2 focus:outline-offset-2 focus:outline-flood"
      >
        <Heading id="correct-changes" className="text-title font-bold">
          สิ่งที่จะเปลี่ยน
        </Heading>
        {changes.length > 0 ? (
          <ul className="space-y-0.5 tabular-nums">
            {changes.map((change) => (
              <li key={change}>{change}</li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-pretty text-mute">
            ยังไม่ได้แก้อะไร ข้อมูลยังเหมือนที่บันทึกไว้ แก้ช่องที่ผิดก่อนบันทึก
          </p>
        )}
      </section>
      {reason && (
        <ReasonField
          id={fieldId('reason')}
          value={reason.value}
          error={errorOf('reason')}
          onChange={reason.onChange}
        />
      )}
      {problems.length > 0 && (
        <ErrorSummary
          ref={summary}
          problems={problems}
          labels={CORRECTION_FIELD_LABEL}
          idOf={fieldId}
        />
      )}
      {problems.length === 0 && failure}
      <div className="flex flex-wrap items-center gap-4 max-sm:flex-col max-sm:items-stretch">
        <SaveButton
          label={affected === 0 ? 'บันทึกการแก้ไข' : `บันทึกการแก้ไขสำหรับ ${affected} คน`}
          saving={saving}
          className={`${registryPrimaryButtonClass} max-sm:w-full`}
        />
        {cancel}
      </div>
    </form>
  );
}
