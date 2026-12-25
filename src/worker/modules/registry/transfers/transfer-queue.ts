import type {
  TransferCancellation,
  TransferListQuery,
  TransferOutcome,
} from '@shared/schemas/work-queues';
import type { OrganizationScope } from '../../../platform/authorization/authorization';
import { standingIdOf } from '../aliases/alias-repository';
import {
  CURRENT_FACTS,
  inScope,
  LAST_VILLAGE_IF_ANY,
  type Condition,
  type PersonRow,
} from '../people/person-repository';
import { unitNamed } from '../people/transfer-repository';
import {
  inState,
  orderOf,
  placeInQueue,
  selectionOf,
  type PlacedItem,
} from '../work-items/queue-list';
import type { QueuePlaceRow } from '../work-queues/queue-row';

/**
 * The Transfer requests as the office works them (Spec #4; #59), read with their outcomes. A
 * request is shown as an item `w` of its queue, with its outcome `d`, as every queue's items are,
 * and of the Person `p` it is about as they stand now, or who stands for them since a merge.
 */
const REQUESTS = `
  (SELECT request_id AS item_id, person_id, current_service_unit_id, receiving_service_unit_id,
          requesting_service_unit_id, reason, requested_at AS opened_at, requested_by
     FROM registry_transfer_request) w
  LEFT JOIN (SELECT request_id AS item_id, outcome, reason, cancelled_because, decided_at,
                    decided_by
               FROM registry_transfer_outcome) d ON d.item_id = w.item_id
  JOIN registry_person p ON p.person_id = ${standingIdOf('person', 'w.person_id')}
  ${CURRENT_FACTS} ${LAST_VILLAGE_IF_ANY}`;

const FROM_AND_TO = `${unitNamed('giving', 'w.current_service_unit_id')}
  ${unitNamed('receiving', 'w.receiving_service_unit_id')}`;

/** A request as the list shows it, over REQUESTS and FROM_AND_TO. */
const LISTED_COLUMNS = `
  w.item_id AS requestId, i.full_name AS fullName,
  vi.code AS villageCode, vi.village_number AS villageNumber, vv.name AS villageName,
  vi.subdistrict_code AS subdistrictCode, sv.name AS subdistrictName,
  w.current_service_unit_id AS currentUnitId, giving.name AS currentUnitName,
  w.receiving_service_unit_id AS receivingUnitId, receiving.name AS receivingUnitName,
  w.opened_at AS openedAt, d.outcome, d.decided_at AS decidedAt`;

export interface ListedTransferRow extends QueuePlaceRow {
  requestId: string;
  fullName: string;
  /** The Primary Responsible Unit when it was requested; whose care they are in now may differ. */
  currentUnitId: string;
  currentUnitName: string;
  receivingUnitId: string;
  receivingUnitName: string;
  openedAt: string;
  outcome: TransferOutcome | null;
  decidedAt: string | null;
}

/** A request whole: who asked and why, what became of it, and how its Person stands now. */
export interface TransferRow
  extends
    ListedTransferRow,
    Pick<
      PersonRow,
      | 'personId'
      | 'serviceUnitId'
      | 'serviceUnitName'
      | 'careVersion'
      | 'registrationStatus'
      | 'vitalStatus'
    > {
  requestingUnitId: string;
  requestingUnitName: string;
  reason: string;
  openedBy: string;
  outcomeReason: string | null;
  cancelledBecause: TransferCancellation | null;
  decidedBy: string | null;
}

export async function findTransfer(db: D1Database, requestId: string): Promise<TransferRow | null> {
  return db
    .prepare(
      `SELECT ${LISTED_COLUMNS}, w.reason, w.requested_by AS openedBy,
              w.requesting_service_unit_id AS requestingUnitId, asking.name AS requestingUnitName,
              d.reason AS outcomeReason, d.cancelled_because AS cancelledBecause,
              d.decided_by AS decidedBy,
              p.person_id AS personId, r.status AS registrationStatus, v.status AS vitalStatus,
              c.primary_service_unit_id AS serviceUnitId, u.name AS serviceUnitName,
              c.version AS careVersion
         FROM ${REQUESTS} ${FROM_AND_TO} ${unitNamed('asking', 'w.requesting_service_unit_id')}
        WHERE w.item_id = ?`,
    )
    .bind(requestId)
    .first<TransferRow>();
}

/** The requests the office asked for, by where the Person lives and whose care they are in now. */
function chosenOf({ state, subdistrict, village, unit }: TransferListQuery) {
  const conditions: Condition[] = [inState(state)];
  if (subdistrict) conditions.push({ sql: 'vi.subdistrict_code = ?', binds: [subdistrict] });
  if (village) conditions.push({ sql: 'vi.code = ?', binds: [village] });
  if (unit === 'unassigned') {
    conditions.push({ sql: 'c.primary_service_unit_id IS NULL', binds: [] });
  } else if (unit) {
    conditions.push({ sql: 'c.primary_service_unit_id = ?', binds: [unit] });
  }
  return selectionOf(REQUESTS, conditions);
}

/** Where a request stands in the list these choices show. */
export const placeOfTransfer = (db: D1Database, query: TransferListQuery, item: PlacedItem) =>
  placeInQueue(db, query, chosenOf(query), item);

export async function listTransfers(
  db: D1Database,
  query: TransferListQuery,
  size: number,
): Promise<{ rows: ListedTransferRow[]; hasMore: boolean }> {
  const { from, where, binds } = chosenOf(query);
  const { by, newestFirst } = orderOf(query);
  const { results } = await db
    .prepare(
      `SELECT ${LISTED_COLUMNS} FROM ${from} ${FROM_AND_TO}
        WHERE ${where}
        ORDER BY ${by}${newestFirst ? ' DESC' : ''}, w.item_id LIMIT ? OFFSET ?`,
    )
    .bind(...binds, size + 1, (query.page - 1) * size)
    .all<ListedTransferRow>();
  return { rows: results.slice(0, size), hasMore: results.length > size };
}

/** A request as the unit that made it is told of it, also once it reaches the Person no more. */
export interface OwnTransferRow extends Pick<
  TransferRow,
  | 'requestId'
  | 'personId'
  | 'fullName'
  | 'receivingUnitId'
  | 'receivingUnitName'
  | 'openedAt'
  | 'outcome'
  | 'outcomeReason'
  | 'cancelledBecause'
  | 'decidedAt'
> {
  /** What the Person asked about was called then; whoever stands for them since may be another unit's. */
  nameWhenAsked: string;
  /** 1 while the unit reaches the Person; 0, or null for one with no unit, when it does not. */
  inReach: number | null;
}

/** The requests these units made: those that wait first, then the latest to end. */
export async function listOwnTransfers(
  db: D1Database,
  scope: Extract<OrganizationScope, { kind: 'service-units' }>,
  { page, size }: { page: number; size: number },
): Promise<{ rows: OwnTransferRow[]; hasMore: boolean }> {
  const reached = inScope(scope);
  const { results } = await db
    .prepare(
      `SELECT w.item_id AS requestId, p.person_id AS personId, i.full_name AS fullName,
              named.full_name AS nameWhenAsked,
              w.receiving_service_unit_id AS receivingUnitId, receiving.name AS receivingUnitName,
              w.opened_at AS openedAt, d.outcome, d.reason AS outcomeReason,
              d.cancelled_because AS cancelledBecause, d.decided_at AS decidedAt,
              ${reached.sql} AS inReach
         FROM ${REQUESTS} ${unitNamed('receiving', 'w.receiving_service_unit_id')}
         JOIN registry_person_identity_version named
           ON named.person_id = w.person_id
          AND named.version = (SELECT MAX(version) FROM registry_person_identity_version
                                WHERE person_id = w.person_id AND recorded_at <= w.opened_at)
        WHERE w.requesting_service_unit_id IN (SELECT value FROM json_each(?))
        ORDER BY d.item_id IS NOT NULL, COALESCE(d.decided_at, w.opened_at) DESC, w.item_id
        LIMIT ? OFFSET ?`,
    )
    .bind(...reached.binds, JSON.stringify(scope.serviceUnitIds), size + 1, (page - 1) * size)
    .all<OwnTransferRow>();
  return { rows: results.slice(0, size), hasMore: results.length > size };
}

/** How many requests wait for a decision. */
export async function countPendingTransfers(db: D1Database): Promise<number> {
  const row = await db
    .prepare(
      `SELECT COUNT(*) AS open FROM registry_transfer_request w
        WHERE NOT EXISTS (SELECT 1 FROM registry_transfer_outcome d
                           WHERE d.request_id = w.request_id)`,
    )
    .first<{ open: number }>();
  return row?.open ?? 0;
}
