import { useId } from 'react';
import { controlClass } from '@/components/shell/form-controls';
import { PERMISSION_SETS, ROLES } from '@shared/schemas/access';
import { PERMISSION_SET_HINT, PERMISSION_SET_LABEL, ROLE_LABEL } from './labels';
import type { AccessDraft } from './access-draft';

function toggle<T>(list: T[], item: T, on: boolean): T[] {
  return on ? [...list, item] : list.filter((value) => value !== item);
}

/** Roles and permission sets come from fixed lists; there is no role editor. */
export function AccessFields({
  value,
  onChange,
}: {
  value: AccessDraft;
  onChange: (next: AccessDraft) => void;
}) {
  const id = useId();
  return (
    <div className="grid gap-6 sm:grid-cols-2">
      <fieldset className="space-y-3">
        <legend className="mb-2 text-sm font-semibold text-mute">บทบาท</legend>
        {ROLES.map((role) => (
          <div key={role} className="space-y-2">
            <label className="flex min-h-11 items-center gap-3 sm:min-h-0">
              <input
                type="checkbox"
                className="size-5 accent-flood"
                checked={value.roles.includes(role)}
                onChange={(event) =>
                  onChange({ ...value, roles: toggle(value.roles, role, event.target.checked) })
                }
              />
              {ROLE_LABEL[role]}
            </label>
            {role === 'service_unit_staff' && value.roles.includes(role) && (
              <label className="ml-8 flex flex-col gap-1 text-sm text-mute">
                รหัสหน่วยบริการ
                <input
                  required
                  className={controlClass}
                  value={value.serviceUnitId}
                  onChange={(event) => onChange({ ...value, serviceUnitId: event.target.value })}
                />
              </label>
            )}
          </div>
        ))}
      </fieldset>
      <fieldset className="space-y-3">
        <legend className="mb-2 text-sm font-semibold text-mute">ชุดสิทธิ์</legend>
        {PERMISSION_SETS.map((set) => (
          <div key={set}>
            <label className="flex items-start gap-3">
              <input
                type="checkbox"
                className="mt-1 size-5 accent-flood"
                aria-describedby={`${id}-${set}`}
                checked={value.permissionSets.includes(set)}
                onChange={(event) =>
                  onChange({
                    ...value,
                    permissionSets: toggle(value.permissionSets, set, event.target.checked),
                  })
                }
              />
              {PERMISSION_SET_LABEL[set]}
            </label>
            <p id={`${id}-${set}`} className="ml-8 text-[13px] text-mute">
              {PERMISSION_SET_HINT[set]}
            </p>
          </div>
        ))}
      </fieldset>
    </div>
  );
}
