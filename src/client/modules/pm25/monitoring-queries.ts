import { PM25_MODULE } from '@shared/modules/pm25';
import type { IssueEquipment, ReturnEquipment } from '@shared/schemas/pm25-equipment';
import type { EndMonitoring, Enroll } from '@shared/schemas/pm25-monitoring';
import { queryOptions } from '@tanstack/react-query';
import type { InferResponseType } from 'hono/client';
import { equipmentClient, monitoringClient, okBody } from '@/lib/api';
import { personSectionsKey } from '../person-page-sections';
import { pm25Error } from './pm25-error';

export type Monitoring = InferResponseType<
  (typeof monitoringClient)[':handle']['monitoring']['$get'],
  200
>;
export type CurrentEnrollment = NonNullable<Monitoring['enrollment']>;
export type EligibleReason = Extract<
  Monitoring['eligibility'],
  { state: 'eligible' }
>['reasons'][number];
export type PastEnrollment = Monitoring['earlier'][number];
export type Equipment = Monitoring['equipment'];
export type IssuedItem = Equipment['out'][number];
export type ReturnedItem = Equipment['returned'][number];

/** A Person's PM2.5 section. Nothing of it is kept once their page is left, as with the page itself. */
export const monitoringQueryOptions = (handle: string) =>
  queryOptions({
    queryKey: [...personSectionsKey(handle), PM25_MODULE.moduleId] as const,
    retry: false,
    gcTime: 0,
    networkMode: 'always',
    queryFn: async () =>
      okBody(await monitoringClient[':handle'].monitoring.$get({ param: { handle } }), pm25Error),
  });

export const enroll = async (handle: string, json: Enroll) =>
  okBody(
    await monitoringClient[':handle'].monitoring.$post({ param: { handle }, json }),
    pm25Error,
  );

export const endMonitoring = async (handle: string, json: EndMonitoring) =>
  okBody(
    await monitoringClient[':handle'].monitoring.end.$post({ param: { handle }, json }),
    pm25Error,
  );

export const issueEquipment = async (handle: string, json: IssueEquipment) =>
  okBody(await equipmentClient[':handle'].equipment.$post({ param: { handle }, json }), pm25Error);

export const returnEquipment = async (handle: string, json: ReturnEquipment) =>
  okBody(
    await equipmentClient[':handle'].equipment.return.$post({ param: { handle }, json }),
    pm25Error,
  );
