import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { focusField } from '@/components/shell/focus-field';
import { focusRing, secondaryButtonClass } from '@/components/shell/form-controls';
import { PageReadState } from '@/components/shell/page-read-state';
import { SaveButton } from '@/components/shell/save-button';
import { SaveFailure } from '@/components/shell/save-failure';
import { failureCode } from '@/lib/failure-code';
import { usePageRead } from '@/lib/use-page-read';
import type { DwellingCorrection } from '@shared/schemas/person';
import type { ItemOutcome } from '@shared/schemas/work-queues';
import { CorrectionForm } from './correction-form';
import { DECISION_REFUSAL } from './people-labels';
import {
  correctDwelling,
  dwellingQueryOptions,
  DWELLINGS_KEY,
  registrationOptionsQueryOptions,
} from './people-queries';
import { DECISION_REASON_MISSING, ReasonField } from './reason-field';
import { useReasonDraft } from './reason-draft';
import { confirmItem } from './review-queries';

/** Refusals for which what the view shows is out of date. */
const SHOWN_IS_OLD = new Set(['VALUES_CHANGED', 'RESIDENTS_CHANGED', 'DWELLING_NOT_FOUND']);

/** What a decision did: its outcome, and whether the house is back in the queue as a new item. */
export interface Decided {
  outcome: ItemOutcome;
  raisedAgain: boolean;
}

/**
 * Deciding one item, with one reason (Spec #4 stories 10, 42, 43): confirm the record as it
 * stands, or correct the house, which resolves the item in the same save. Neither is
 * offered as the better answer, so the two look alike.
 */
export function Decision({
  itemHandle,
  version,
  dwellingHandle,
  correcting,
  setCorrecting,
  onDecided,
  onOvertaken,
  readAgain,
}: {
  itemHandle: string;
  /** The address version the view shows: what is decided is what was seen. */
  version: number | null;
  /** The house to correct, where correcting it answers the item. */
  dwellingHandle: string | null;
  correcting: boolean;
  setCorrecting: (correcting: boolean) => void;
  onDecided: (decided: Decided) => Promise<void>;
  /** A colleague decided it first. */
  onOvertaken: () => Promise<void>;
  readAgain: () => Promise<void>;
}) {
  const queryClient = useQueryClient();
  const { reason, setReason, forget } = useReasonDraft(itemHandle);
  const [checked, setChecked] = useState(false);
  const id = useId();
  const reasonId = `${id}-reason`;
  const decide = useMutation({
    mutationFn: async (correction: DwellingCorrection | null): Promise<Decided> => {
      const stated = reason.trim();
      if (correction === null || dwellingHandle === null || version === null) {
        await confirmItem(itemHandle, { version, reason: stated });
        return { outcome: 'confirmed', raisedAgain: false };
      }
      const { raisedAgain } = await correctDwelling(dwellingHandle, {
        ...correction,
        resolves: { item: itemHandle, version, reason: stated },
      });
      return { outcome: 'corrected', raisedAgain };
    },
    onSuccess: async (decided) => {
      forget();
      await onDecided(decided);
    },
    onError: async (failure) => {
      const code = failureCode(failure) ?? '';
      if (code === 'ITEM_ALREADY_DECIDED') await onOvertaken();
      if (!SHOWN_IS_OLD.has(code)) return;
      // The house first: the form starts again from it once the item's version moves on.
      await queryClient.invalidateQueries({ queryKey: DWELLINGS_KEY });
      await readAgain();
    },
  });
  const failure = decide.isError && (
    <SaveFailure key={decide.submittedAt} failure={decide.error} reasons={DECISION_REFUSAL} />
  );

  // Back from a cancelled correction, the keyboard is on the button that opened it.
  const correctButton = useRef<HTMLButtonElement>(null);
  const cancelled = useRef(false);
  useEffect(() => {
    if (correcting || !cancelled.current) return;
    cancelled.current = false;
    correctButton.current?.focus();
  }, [correcting]);

  if (correcting && dwellingHandle !== null) {
    return (
      <ItemCorrection
        // Started again from the record as it is now, once the view has been read again.
        key={version}
        dwellingHandle={dwellingHandle}
        saving={decide.isPending}
        failure={failure}
        clearFailure={decide.reset}
        reason={{ value: reason, onChange: setReason }}
        onSubmit={(correction) => decide.mutate(correction)}
        onCancel={() => {
          cancelled.current = true;
          decide.reset();
          setCorrecting(false);
        }}
      />
    );
  }

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (decide.isPending) return;
    setChecked(true);
    if (reason.trim() === '') {
      decide.reset();
      focusField(reasonId);
      return;
    }
    decide.mutate(null);
  };
  return (
    <form
      noValidate
      onSubmit={onSubmit}
      aria-labelledby={`${id}-title`}
      className="space-y-3 rounded-xl border border-line bg-card p-4"
    >
      <h3 id={`${id}-title`} className="text-title font-bold">
        ตัดสินรายการนี้
      </h3>
      <ReasonField
        id={reasonId}
        value={reason}
        error={checked && reason.trim() === '' ? DECISION_REASON_MISSING : undefined}
        onChange={setReason}
      />
      {failure}
      <p id={`${id}-confirming`} className="text-sm text-pretty text-mute">
        ยืนยันตามเดิมจะปิดรายการนี้โดยไม่แก้ข้อมูล
        {dwellingHandle !== null && ' และจะไม่ถามอีกจนกว่าหมู่บ้านหรือพิกัดจะเปลี่ยน'}
      </p>
      <div className="flex flex-wrap items-center gap-3 max-sm:flex-col max-sm:items-stretch">
        <SaveButton
          label="ยืนยันตามเดิม"
          saving={decide.isPending}
          describedBy={`${id}-confirming`}
          className={`${secondaryButtonClass} max-sm:w-full`}
        />
        {dwellingHandle !== null && (
          <button
            ref={correctButton}
            type="button"
            disabled={decide.isPending}
            onClick={() => {
              decide.reset();
              setCorrecting(true);
            }}
            className={`${secondaryButtonClass} max-sm:w-full`}
          >
            แก้ไขข้อมูลบ้าน
          </button>
        )}
      </div>
    </form>
  );
}

/** The Dwelling Correction of an item's house, in place of the two answers. */
function ItemCorrection({
  dwellingHandle,
  onCancel,
  ...form
}: {
  dwellingHandle: string;
  onCancel: () => void;
} & Pick<
  Parameters<typeof CorrectionForm>[0],
  'saving' | 'failure' | 'clearFailure' | 'reason' | 'onSubmit'
>) {
  const house = useQuery(dwellingQueryOptions(dwellingHandle));
  const options = useQuery(registrationOptionsQueryOptions);
  const houseRead = usePageRead(house);
  const optionsRead = usePageRead(options);
  const heading = useRef<HTMLHeadingElement>(null);
  // A form opened in place of its button takes the keyboard (as the Unassigned queue's does).
  useEffect(() => heading.current?.focus({ preventScroll: true }), []);
  // Once it is there to scroll to, it goes to the top, so that on a phone its first field shows.
  const ready = house.data !== undefined && options.data !== undefined;
  useEffect(() => {
    if (ready) heading.current?.scrollIntoView?.({ block: 'start' });
  }, [ready]);
  return (
    <div className="space-y-3">
      <h3
        ref={heading}
        tabIndex={-1}
        className={`scroll-mt-4 rounded-[4px] text-title font-bold ${focusRing}`}
      >
        แก้ไขข้อมูลบ้าน
      </h3>
      {houseRead.status !== 'ready' || house.data === undefined ? (
        <PageReadState read={houseRead} title="โหลดข้อมูลบ้านหลังนี้ไม่สำเร็จ" />
      ) : optionsRead.status !== 'ready' || options.data === undefined ? (
        <PageReadState read={optionsRead} title="โหลดแบบฟอร์มแก้ไขไม่สำเร็จ" />
      ) : (
        <CorrectionForm
          {...form}
          heading="h4"
          dwelling={house.data}
          options={options.data}
          cancel={
            <button
              type="button"
              onClick={onCancel}
              className={`${secondaryButtonClass} max-sm:w-full`}
            >
              ยกเลิก
            </button>
          }
        />
      )}
    </div>
  );
}
