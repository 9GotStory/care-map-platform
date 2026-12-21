import { MAX_STATUS_NOTE_LENGTH, STAYING_REASONS } from '@shared/schemas/evacuation-status';
import { controlClass } from '@/components/shell/form-controls';
import { Field, invalidControl } from '@/components/shell/form-fields';
import type { EventListPage } from './flood-queries';
import { RadioRows } from '@/components/shell/radio-rows';
import { ELSEWHERE, type StatusDraft, type StatusField, type StatusProblems } from './status-draft';
import { STAYING_REASON } from './status-labels';

type EvacuationLocation = EventListPage['evacuationLocations'][number];

/** A place as people tell it from another of the same name: with its village. */
const placeText = ({ name, village }: EvacuationLocation) =>
  village ? `${name} (ม.${village.villageNumber} ${village.name})` : name;

/** What the chosen status needs besides (Spec #2 stories 40–42); nothing for the others. */
export function StatusDetails({
  idOf,
  draft,
  locations,
  problems,
  onChange,
}: {
  idOf: (field: StatusField) => string;
  draft: StatusDraft;
  locations: readonly EvacuationLocation[];
  problems: StatusProblems;
  onChange: (changed: Partial<StatusDraft>) => void;
}) {
  switch (draft.status) {
    case 'evacuated':
      return (
        <>
          <Field id={idOf('place')} label="จุดอพยพ" error={problems.place}>
            {(control) => (
              <select
                {...control}
                className={`${controlClass} ${invalidControl} w-full`}
                value={draft.place}
                onChange={(event) => onChange({ place: event.target.value })}
              >
                <option value="">เลือก</option>
                {locations.map((location) => (
                  <option key={location.locationId} value={location.locationId}>
                    {placeText(location)}
                  </option>
                ))}
                <option value={ELSEWHERE}>ที่อื่นนอกรายการ</option>
              </select>
            )}
          </Field>
          {draft.place === ELSEWHERE && (
            <Field id={idOf('where')} label="ไปที่ไหน" error={problems.where}>
              {(control) => (
                <input
                  {...control}
                  autoComplete="off"
                  maxLength={MAX_STATUS_NOTE_LENGTH}
                  className={`${controlClass} ${invalidControl}`}
                  value={draft.where}
                  onChange={(event) => onChange({ where: event.target.value })}
                />
              )}
            </Field>
          )}
        </>
      );
    case 'staying_in_place':
      return (
        <RadioRows
          id={idOf('reason')}
          legend="เหตุผลที่อยู่ที่เดิม"
          legendClass="mb-1 text-sm text-mute"
          value={draft.reason}
          options={STAYING_REASONS.map((value) => ({ value, label: STAYING_REASON[value] }))}
          error={problems.reason}
          onChange={(reason) => onChange({ reason })}
        />
      );
    case 'unreachable':
      return (
        <Field id={idOf('tried')} label="ลองติดต่ออย่างไรแล้ว (ไม่บังคับ)">
          {(control) => (
            <input
              {...control}
              autoComplete="off"
              maxLength={MAX_STATUS_NOTE_LENGTH}
              className={controlClass}
              value={draft.tried}
              onChange={(event) => onChange({ tried: event.target.value })}
            />
          )}
        </Field>
      );
    default:
      return null;
  }
}
