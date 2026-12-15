import type { ModulePermissions } from '../../platform/authorization/authorization';

/**
 * The PM2.5 Module's permissions (ADR-0009, ADR-0015). Service Unit Staff and
 * District Health Office Staff watch the air; a System Administrator does not.
 */
export const READING_ACTIONS = { view: 'reading.view' } as const;

const WATCHING = Object.values(READING_ACTIONS);

export const PM25_PERMISSIONS: ModulePermissions = {
  namespace: 'pm25',
  actions: WATCHING,
  roleGrants: {
    service_unit_staff: WATCHING,
    district_health_office_staff: WATCHING,
  },
};
