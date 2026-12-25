import { keepPreviousData, queryOptions } from '@tanstack/react-query';
import type { InferResponseType } from 'hono/client';
import type { TransferWithdrawal } from '@shared/schemas/transfer';
import { unitTransfersClient } from '@/lib/api';
import { READ_WHEN_ASKED } from './queue-lists';
import { unwrap } from './work-queue-queries';

/** The root of what a unit reads of its own Transfer requests. */
export const UNIT_TRANSFERS_KEY = ['unit-transfers'] as const;

export type UnitTransfer = InferResponseType<
  (typeof unitTransfersClient)['index']['$get'],
  200
>['requests'][number];

/** A page of the requests this unit made (Spec #4 story 115). */
export const unitTransfersQueryOptions = (page: number) =>
  queryOptions({
    queryKey: [...UNIT_TRANSFERS_KEY, page],
    ...READ_WHEN_ASKED,
    placeholderData: keepPreviousData,
    queryFn: async () =>
      unwrap(await unitTransfersClient.index.$get({ query: { page: String(page) } })),
  });

/** Takes back a request this unit made, with the reason (Spec #4 story 110). */
export const withdrawTransfer = async (handle: string, withdrawal: TransferWithdrawal) =>
  unwrap(
    await unitTransfersClient[':handle'].withdrawal.$post({ param: { handle }, json: withdrawal }),
  );
