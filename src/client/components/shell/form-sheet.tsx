import { useQuery } from '@tanstack/react-query';
import { useId, type FormEvent, type KeyboardEvent, type ReactNode } from 'react';
import { sessionQueryOptions, showsSyntheticDataLabel } from '@/features/session/queries';
import { PanelActions, PanelCancel, PanelDialog } from './panel-dialog';
import { SaveButton } from './save-button';
import { SyntheticDataLabel } from './synthetic-data-label';

/**
 * A panel that changes something of an event: DESIGN.md's Update Panel, a bottom sheet on a
 * phone and a centred panel on a desktop. Its title, the Synthetic Data label, what it is
 * about, and ยกเลิก beside the one button that goes on.
 */
export function FormSheet({
  title,
  about,
  submit: { label = 'บันทึก', busyLabel, describedBy, className },
  busy,
  fromTop,
  onClose,
  onSubmit,
  onKeyDown,
  children,
}: {
  title: string;
  about: ReactNode;
  submit: {
    label?: string;
    busyLabel?: string;
    /** The id of what the button is about to do, where the panel repeats it. */
    describedBy?: string;
    /** The button's colour, from form-controls. */
    className: string;
  };
  busy: boolean;
  /** Stands from the top on a desktop, where what it holds grows and shrinks. */
  fromTop?: boolean;
  onClose: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onKeyDown?: (event: KeyboardEvent<HTMLFormElement>) => void;
  children: ReactNode;
}) {
  const id = useId();
  const session = useQuery(sessionQueryOptions);
  return (
    <PanelDialog labelledBy={`${id}-title`} held={busy} fromTop={fromTop} onClose={onClose}>
      <form noValidate onSubmit={onSubmit} onKeyDown={onKeyDown}>
        <div className="flex items-start justify-between gap-3">
          <h2 id={`${id}-title`} className="text-title font-bold">
            {title}
          </h2>
          {/* The sheet covers the one in the event strip. */}
          {showsSyntheticDataLabel(session.data) && <SyntheticDataLabel />}
        </div>
        {about}
        <div className="mt-4 space-y-3">{children}</div>
        <PanelActions>
          <PanelCancel held={busy} onClose={onClose} />
          <SaveButton
            label={label}
            busyLabel={busyLabel}
            saving={busy}
            describedBy={describedBy}
            className={`${className} h-[46px] flex-1 sm:h-[46px]`}
          />
        </PanelActions>
      </form>
    </PanelDialog>
  );
}
