import type { ComponentProps } from 'react';
import { pm25PrimaryButtonClass } from '@/components/shell/form-controls';
import { FormSheet } from '@/components/shell/form-sheet';

/**
 * A panel that records something of an episode (a follow-up, what came of one, a Protection
 * Action, or its area), in the PM2.5 cover colour.
 */
export const Pm25Sheet = ({
  saving,
  saveDescribedBy,
  ...sheet
}: Pick<
  ComponentProps<typeof FormSheet>,
  'title' | 'about' | 'onClose' | 'onSubmit' | 'children'
> & {
  saving: boolean;
  /** The id of what บันทึก is about to record, where the panel repeats it. */
  saveDescribedBy?: string;
}) => (
  <FormSheet
    {...sheet}
    busy={saving}
    submit={{ describedBy: saveDescribedBy, className: pm25PrimaryButtonClass }}
  />
);
