import type { Context } from 'hono';
import type { RoleAssignment } from '@shared/schemas/access';
import type { AppEnv } from '../http/app-env';

export interface ServiceUnitName {
  serviceUnitId: string;
  name: string;
}

/**
 * The Service Units a Service Unit Staff role may name (#97), as account management asks about
 * them. A port: they are the registry's master data, and the composition root answers through the
 * registry's Public Contract, so the platform imports no Module.
 */
export interface ServiceUnitDirectory {
  exists(serviceUnitId: string): Promise<boolean>;
  /** Every Service Unit, with its name now. */
  names(): Promise<ServiceUnitName[]>;
}

/**
 * The directory for one request, asked on the context its account was authorized with; undefined
 * while the registry is not Activated, when there is nothing to check a unit against.
 */
export type ServiceUnitSource = (c: Context<AppEnv>) => Promise<ServiceUnitDirectory | undefined>;

/**
 * What master data says of the Service Unit a role names: its name now; that it holds no such
 * unit, which the system shows and never puts right by itself; or that it cannot be checked.
 */
export type NamedServiceUnit =
  { state: 'known'; name: string } | { state: 'unknown' } | { state: 'unchecked' };

/** A role as account management shows it: Service Unit Staff with what is known of their unit. */
export type ShownRole =
  | Exclude<RoleAssignment, { role: 'service_unit_staff' }>
  | (Extract<RoleAssignment, { role: 'service_unit_staff' }> & { serviceUnit: NamedServiceUnit });

function namedUnit(
  serviceUnitId: string,
  units: readonly ServiceUnitName[] | undefined,
): NamedServiceUnit {
  if (units === undefined) return { state: 'unchecked' };
  const unit = units.find((known) => known.serviceUnitId === serviceUnitId);
  return unit ? { state: 'known', name: unit.name } : { state: 'unknown' };
}

/** The roles as they are recorded, against the units master data holds, if it could be asked. */
export const shownRoles = (
  roles: readonly RoleAssignment[],
  units: readonly ServiceUnitName[] | undefined,
): ShownRole[] =>
  roles.map((assignment) =>
    assignment.role === 'service_unit_staff'
      ? { ...assignment, serviceUnit: namedUnit(assignment.serviceUnitId, units) }
      : assignment,
  );
