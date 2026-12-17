import type { EvacuationStatus } from '@shared/schemas/evacuation-status';
import { StampGlyph, type StampForm } from '@/components/shell/stamp-glyph';
import { STATUS_COLOUR } from './status-style';

const FORM: Record<EvacuationStatus, StampForm> = {
  not_contacted: 'dotted_box',
  awaiting: 'dashed_ring',
  evacuated: 'checked_ring',
  staying_in_place: 'half_ring',
  unreachable: 'struck_ring',
};

/** A status's glyph: the same in the stamp and in the update panel's options. */
export const StatusGlyph = ({ status }: { status: EvacuationStatus }) => (
  <StampGlyph form={FORM[status]} className={STATUS_COLOUR[status]} />
);
