import type { Context } from 'hono';
import type { DwellingCorrection } from '@shared/schemas/person';
import type { AuditEntryInput } from '../../../platform/audit/audit-log';
import type { AppEnv } from '../../../platform/http/app-env';
import type { Refusal } from '../../../platform/http/refusal';
import { DWELLING_ACTIONS } from '../permissions';
import { DECIDE, ITEM_NOT_FOUND, itemResolvedEvent, itemToDecide, mayDecide } from './decision';
import { isVillageItem } from './village-conflict';
import { resolvedByStatement, VALUES_CHANGED } from './work-item-repository';

/** The decision a correction carries: its statement, written with the new address version. */
interface ResolvedByCorrection {
  statement(addressVersion: number, recorded: { at: string; by: string }): D1PreparedStatement;
  event: D1PreparedStatement;
  entry: AuditEntryInput;
}

/**
 * What a Dwelling Correction started from an item adds to its own change (Spec #4 story
 * 42): the decision that it resolved the item, its event and its audit entry, all in one
 * batch. Refused to whoever may not decide items, and for an item that is not about this
 * Dwelling's village and location or whose address changed since it was shown.
 */
export async function dwellingItemResolved(
  c: Context<AppEnv>,
  dwelling: { id: string; addressVersion: number },
  resolves: NonNullable<DwellingCorrection['resolves']>,
): Promise<ResolvedByCorrection | { refusal: Refusal }> {
  if (!mayDecide(c)) {
    return {
      refusal: {
        code: 'FORBIDDEN',
        message: 'This account may not decide items',
        status: 403,
      },
    };
  }
  const decision = await itemToDecide(c, 'data_quality_review', resolves.item, resolves.reason);
  if ('refusal' in decision) return decision;
  const { item, reason } = decision;
  if (item.subjectKind !== 'dwelling' || item.subjectId !== dwelling.id || !isVillageItem(item)) {
    return { refusal: { ...ITEM_NOT_FOUND, target: item.itemId } };
  }
  // Corrected from what the item's view showed: a correction made since is said, not overwritten.
  if (resolves.version !== dwelling.addressVersion) {
    return { refusal: { ...VALUES_CHANGED, status: 409, target: item.itemId } };
  }
  return {
    statement: (addressVersion: number, recorded: { at: string; by: string }) =>
      resolvedByStatement(c.env.DB, {
        itemId: item.itemId,
        outcome: 'corrected',
        operation: {
          action: DWELLING_ACTIONS.correct,
          reference: `${dwelling.id} v${addressVersion}`,
        },
        reason,
        at: recorded.at,
        by: recorded.by,
      }),
    event: itemResolvedEvent(c, item, 'corrected'),
    entry: { ...DECIDE, outcome: 'granted', targetReference: item.itemId, reason },
  };
}
