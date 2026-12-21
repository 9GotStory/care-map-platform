import type { Context } from 'hono';
import type { AppEnv } from '../../../platform/http/app-env';
import type { Refusal } from '../../../platform/http/refusal';
import { registryContractOf, type PrimaryResponsibleUnit } from '../../registry/public-contract';
import { followUpInLine, type FollowUpInLine } from './monitoring-record-repository';

/** Unknown, or about a Person out of reach: told apart only to the Audit Log. */
export const FOLLOW_UP_NOT_FOUND: Refusal = {
  code: 'FOLLOW_UP_NOT_FOUND',
  message: 'No such follow-up in reach',
  status: 404,
};

/**
 * The follow-up a handle from a Person's history names, if its Person is in this reader's reach
 * now, with whose they are; or the refusal, which names the Person to the Audit Log alone.
 */
export async function followUpInReach(
  c: Context<AppEnv>,
  handle: string,
): Promise<
  { followUp: FollowUpInLine; responsibleUnit: PrimaryResponsibleUnit } | { refusal: Refusal }
> {
  const recordId = await c.var.handles.resolve('monitoring-record', handle);
  const followUp = recordId ? await followUpInLine(c.env.DB, recordId) : null;
  // Whoever is out of reach has no row here, and is never taken for Unassigned.
  const [responsible] = followUp
    ? await registryContractOf(c).responsibleUnits(c.var.authorization, {
        personIds: [followUp.personId],
      })
    : [];
  return followUp && responsible
    ? { followUp, responsibleUnit: responsible.responsibleUnit }
    : { refusal: { ...FOLLOW_UP_NOT_FOUND, target: followUp?.personId } };
}

/** The follow-up was put right since its handle was given: only what stands is acted on. */
export const ALREADY_CORRECTED = {
  code: 'ALREADY_CORRECTED',
  message: 'This follow-up was corrected since',
  status: 409,
} as const satisfies Refusal;
