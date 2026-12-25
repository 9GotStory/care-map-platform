import { useMutation, type NetworkMode } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { type DateDraft, dateOf, todayDraft } from '@/lib/date-draft';
import type { RefusalReasons } from '@/lib/failure-code';
import { thaiCalendarDateAt } from '@/lib/thai-date';
import { secondaryButtonClass } from './form-controls';
import { DateFields } from './form-fields';
import { smallLinkClass } from './page-style';
import { SaveButton } from './save-button';
import { SaveFailure } from './save-failure';

export interface DatedActionProps<T> {
  /** What opens the form; it ends in "…" when it only asks to confirm. */
  label: string;
  /** Who or what it acts on, when the label alone does not say: added to its accessible name. */
  about?: string;
  dateLabel: string;
  confirmLabel: string;
  explanation?: ReactNode;
  reasons: RefusalReasons;
  /** What to do when a save got no answer, where that is not to look in a list. */
  whenUnsure?: string;
  /** What to do after this refusal, where that is not to correct the form and save again. */
  whenNotSaved?: (failure: unknown) => string | undefined;
  /** What else the form asks before the day, shown with its problems once a save is tried. */
  fields?: (tried: boolean) => ReactNode;
  /** What those fields read as, or null while they still have a problem: nothing is sent. */
  value?: T | null;
  save: (effectiveDate: string, value: T) => Promise<unknown>;
  /** Reads again what the save changed, before the form closes; told what was saved. */
  onSaved: (effectiveDate: string, value: T) => Promise<void>;
  onFailed?: (failure: unknown) => void;
  /** `always` lets a save made offline fail and say so, rather than be sent later, unseen. */
  networkMode?: NetworkMode;
  /** What else is wrong with a day that is not after today, if anything. */
  dateProblem?: (date: string) => string | undefined;
  onOpen?: () => void;
  /** The save is said outside the form, by what takes the keyboard: closing leaves it there. */
  saidElsewhere?: boolean;
  /** The form closed, saved or not: whatever its fields held is cleared. */
  onClose?: () => void;
}

const withoutEllipsis = (label: string) => label.replace(/…$/, '');

/**
 * One named operation on the person page that takes a day (#16), such as adding a device
 * or ending one, for the registry's sections and those Modules add (#44).
 * It opens as an inline form with the day (today unless changed, never after it,
 * #1 story 111) and says what it does before it is confirmed. What opens it is a
 * quiet text action, so a record with many members still reads as a record.
 */
export function DatedAction<T = undefined>({
  label,
  about,
  onOpen,
  onClose,
  saidElsewhere = false,
  ...form
}: DatedActionProps<T>) {
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  // Closing the form gives the keyboard back to what opened it, while it is still there.
  const [closed, setClosed] = useState(false);
  useEffect(() => {
    if (closed) opener.current?.focus();
  }, [closed]);
  const named = about ? `${withoutEllipsis(label)} ${about}` : withoutEllipsis(label);
  if (!open) {
    return (
      <button
        ref={opener}
        type="button"
        // The visible words first, so it can be called by what it shows (WCAG 2.5.3).
        aria-label={about ? `${named}${label.endsWith('…') ? '…' : ''}` : undefined}
        onClick={() => {
          setClosed(false);
          setOpen(true);
          onOpen?.();
        }}
        className={`${smallLinkClass} text-left`}
      >
        {label}
      </button>
    );
  }
  return (
    <DatedForm
      {...form}
      title={named}
      onDone={(saved) => {
        setOpen(false);
        setClosed(!(saved && saidElsewhere));
        onClose?.();
      }}
    />
  );
}

function DatedForm<T>({
  dateLabel,
  dateProblem,
  confirmLabel,
  explanation,
  reasons,
  whenUnsure,
  whenNotSaved,
  fields,
  value,
  save,
  onSaved,
  onFailed,
  networkMode,
  title,
  onDone,
}: Omit<DatedActionProps<T>, 'label' | 'about' | 'onOpen' | 'onClose' | 'saidElsewhere'> & {
  /** What the form does and to whom, as its accessible name. */
  title: string;
  onDone: (saved: boolean) => void;
}) {
  const id = useId();
  const form = useRef<HTMLFormElement>(null);
  const [draft, setDraft] = useState<DateDraft>(() => todayDraft(Date.now()));
  // Today as the form opened: nothing is dated after it.
  const [today] = useState(() => thaiCalendarDateAt(Date.now()));
  const [tried, setTried] = useState(false);
  const [refused, setRefused] = useState(0);
  const mutation = useMutation({
    networkMode,
    mutationFn: ({ effectiveDate, checked }: { effectiveDate: string; checked: T }) =>
      save(effectiveDate, checked),
    onSuccess: async (_answer, { effectiveDate, checked }) => {
      await onSaved(effectiveDate, checked);
      onDone(true);
    },
    onError: onFailed,
  });
  // Opened: the keyboard goes to its first field.
  useEffect(() => {
    form.current?.querySelector<HTMLElement>('input, select, textarea, button')?.focus();
  }, []);
  // A save refused before sending: the keyboard goes to the first thing to correct.
  useEffect(() => {
    if (refused === 0) return;
    form.current
      ?.querySelector<HTMLElement>('[aria-invalid="true"], fieldset[aria-describedby] input')
      ?.focus();
  }, [refused]);
  const date = dateOf(draft);
  const problem =
    'problem' in date
      ? date.problem
      : date.date > today
        ? 'วันที่ต้องไม่เลยวันนี้'
        : dateProblem?.(date.date);
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    mutation.reset();
    setTried(true);
    if (value === null || problem !== undefined || !('date' in date)) {
      setRefused((count) => count + 1);
      return;
    }
    // Without fields of its own, the form has nothing but the day to send.
    mutation.mutate({ effectiveDate: date.date, checked: value as T });
  };
  return (
    <form
      ref={form}
      noValidate
      aria-label={title}
      onSubmit={onSubmit}
      className="mt-2 w-full basis-full space-y-3 rounded-lg border border-line p-3"
    >
      {fields?.(tried)}
      <DateFields
        id={`${id}-date`}
        legend={dateLabel}
        value={draft}
        error={tried ? problem : undefined}
        onChange={setDraft}
      />
      {explanation && <p className="text-sm text-pretty text-mute">{explanation}</p>}
      {mutation.isError && (
        <SaveFailure
          failure={mutation.error}
          reasons={reasons}
          whenNotSaved={whenNotSaved?.(mutation.error)}
          whenUnsure={whenUnsure}
        />
      )}
      <div className="flex flex-wrap items-center gap-4 max-sm:flex-col max-sm:items-stretch">
        <SaveButton
          label={confirmLabel}
          saving={mutation.isPending}
          className={`${secondaryButtonClass} max-sm:w-full`}
        />
        <button
          type="button"
          onClick={() => onDone(false)}
          className={`${smallLinkClass} justify-center`}
        >
          ยกเลิก
        </button>
      </div>
    </form>
  );
}
