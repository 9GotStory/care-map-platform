import { PM25_MODULE } from '@shared/modules/pm25';
import type {
  CorrectFollowUp,
  RecordFollowUp,
  RecordReferralOutcome,
} from '@shared/schemas/pm25-follow-up';
import { queryOptions } from '@tanstack/react-query';
import type { InferResponseType } from 'hono/client';
import {
  followUpCorrectionClient,
  followUpOptionsClient,
  followUpRecordClient,
  okBody,
  referralOutcomeClient,
} from '@/lib/api';
import { pm25Error } from './pm25-error';

export type FollowUpOptions = InferResponseType<
  (typeof followUpOptionsClient)['index']['$get'],
  200
>;
export type RecordedFollowUp = InferResponseType<
  (typeof followUpRecordClient)[':episodeId']['follow-ups']['$post'],
  201
>;

/**
 * What a follow-up is recorded by choosing from: the declared lists, the destinations of
 * master data, and the Warning-sign Screening in force, if any. Read again each time a panel
 * opens, since the lists are versioned.
 */
export const followUpOptionsQueryOptions = queryOptions({
  queryKey: [PM25_MODULE.moduleId, 'follow-up-options'] as const,
  staleTime: 0,
  queryFn: async () => okBody(await followUpOptionsClient.index.$get(), pm25Error),
});

export const recordFollowUp = async (episodeId: string, json: RecordFollowUp) =>
  okBody(
    await followUpRecordClient[':episodeId']['follow-ups'].$post({ param: { episodeId }, json }),
    pm25Error,
  );

export const recordReferralOutcome = async (json: RecordReferralOutcome) =>
  okBody(await referralOutcomeClient.index.$post({ json }), pm25Error);

export const correctFollowUp = async (json: CorrectFollowUp) =>
  okBody(await followUpCorrectionClient.index.$post({ json }), pm25Error);
