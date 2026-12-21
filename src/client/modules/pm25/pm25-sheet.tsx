import { useQuery } from '@tanstack/react-query';
import { useId, type FormEvent, type ReactNode } from 'react';
import { pm25PrimaryButtonClass } from '@/components/shell/form-controls';
import { PanelActions, PanelCancel, PanelDialog } from '@/components/shell/panel-dialog';
import { SaveButton } from '@/components/shell/save-button';
import { SyntheticDataLabel } from '@/components/shell/synthetic-data-label';
import { sessionQueryOptions, showsSyntheticDataLabel } from '@/features/session/queries';

/**
 * A panel that records something of an episode (a follow-up, what came of one, or a Protection
 * Action): DESIGN.md's Update Panel,
 * a bottom sheet on a phone and a centred panel on a desktop, in the PM2.5 cover colour. Its
 * title, the Synthetic Data label, what it is about, and ยกเลิก / บันทึก.
 */
export function Pm25Sheet({
  title,
  about,
  saving,
  onClose,
  onSubmit,
  saveDescribedBy,
  children,
}: {
  title: string;
  about: ReactNode;
  saving: boolean;
  onClose: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  /** The id of what บันทึก is about to record, where the panel repeats it. */
  saveDescribedBy?: string;
  children: ReactNode;
}) {
  const id = useId();
  const session = useQuery(sessionQueryOptions);
  return (
    <PanelDialog labelledBy={`${id}-title`} held={saving} onClose={onClose}>
      <form noValidate onSubmit={onSubmit}>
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
          <PanelCancel held={saving} onClose={onClose} />
          <SaveButton
            label="บันทึก"
            saving={saving}
            describedBy={saveDescribedBy}
            className={`${pm25PrimaryButtonClass} h-[46px] flex-1 sm:h-[46px]`}
          />
        </PanelActions>
      </form>
    </PanelDialog>
  );
}
