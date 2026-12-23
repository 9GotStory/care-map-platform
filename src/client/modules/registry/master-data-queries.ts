import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query';
import type { InferResponseType } from 'hono/client';
import type {
  AddServiceUnit,
  AddSubdistrict,
  AddVillage,
  ServiceUnitDetails,
} from '@shared/schemas/master-data';
import { accountsQueryOptions } from '@/features/accounts/queries';
import { masterDataClient, okBody } from '@/lib/api';

export type MasterData = InferResponseType<(typeof masterDataClient)['index']['$get'], 200>;
export type SubdistrictView = MasterData['subdistricts'][number];
export type ServiceUnitView = MasterData['serviceUnits'][number];

/** The server's refusal or failure code, so the screen can say what happened. */
export class MasterDataRequestError extends Error {
  constructor(readonly code: string | undefined) {
    super(code ?? 'UNKNOWN');
  }
}

const unwrap = <R extends { ok: boolean; status: number; json(): Promise<unknown> }>(response: R) =>
  okBody(response, (code) => new MasterDataRequestError(code));

export const masterDataQueryOptions = queryOptions({
  queryKey: ['master-data'] as const,
  retry: false,
  queryFn: async () => unwrap(await masterDataClient.index.$get()),
});

export async function addSubdistrict(input: AddSubdistrict) {
  return unwrap(await masterDataClient.subdistricts.$post({ json: input }));
}

export async function renameSubdistrict(code: string, name: string) {
  return unwrap(
    await masterDataClient.subdistricts[':code'].$put({ param: { code }, json: { name } }),
  );
}

export async function addVillage(input: AddVillage) {
  return unwrap(await masterDataClient.villages.$post({ json: input }));
}

export async function renameVillage(code: string, name: string) {
  return unwrap(await masterDataClient.villages[':code'].$put({ param: { code }, json: { name } }));
}

export async function addServiceUnit(input: AddServiceUnit) {
  return unwrap(await masterDataClient['service-units'].$post({ json: input }));
}

export async function correctServiceUnit(serviceUnitId: string, input: ServiceUnitDetails) {
  return unwrap(
    await masterDataClient['service-units'][':serviceUnitId'].$put({
      param: { serviceUnitId },
      json: input,
    }),
  );
}

export async function setServiceArea(serviceUnitId: string, villageCodes: string[]) {
  return unwrap(
    await masterDataClient['service-units'][':serviceUnitId']['service-area'].$put({
      param: { serviceUnitId },
      json: { villageCodes },
    }),
  );
}

/**
 * A change to master data; once saved, master data is read again so the screen shows it, and so
 * are the accounts when next opened, whose roles name its Service Units (#97).
 */
export function useMasterDataChange<T>(change: (input: T) => Promise<unknown>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: change,
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: masterDataQueryOptions.queryKey }),
        queryClient.invalidateQueries({ queryKey: accountsQueryOptions.queryKey }),
      ]),
  });
}
