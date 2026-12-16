import { MAX_STATUS_NOTE_LENGTH, STAYING_REASONS } from '@shared/schemas/evacuation-status';
import { wiring } from '@/components/shell/field-wiring';
import { controlClass } from '@/components/shell/form-controls';
import { Field, invalidControl } from '@/components/shell/form-fields';
import type { EventListPage } from './flood-queries';
import { ELSEWHERE, type StatusDraft, type StatusField, type StatusProblems } from './status-draft';
import { STAYING_REASON } from './status-labels';
import { optionClass, radioClass } from './status-style';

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
    case 'staying_in_place': {
      const { control, message } = wiring(idOf('reason'), problems.reason);
      return (
        <fieldset id={control.id} aria-describedby={control['aria-describedby']}>
          <legend className="mb-1 text-sm text-mute">เหตุผลที่อยู่ที่เดิม</legend>
          <div className="grid gap-1.5">
            {STAYING_REASONS.map((reason) => (
              <label key={reason} className={optionClass(problems.reason !== undefined)}>
                <input
                  type="radio"
                  name={control.id}
                  value={reason}
                  checked={draft.reason === reason}
                  onChange={() => onChange({ reason })}
                  className={radioClass}
                />
                {STAYING_REASON[reason]}
              </label>
            ))}
          </div>
          {message}
        </fieldset>
      );
    }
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
