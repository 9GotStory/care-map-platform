import type { Context } from 'hono';
import { displayNamesOf } from '../../../platform/accounts/account-repository';
import type { OrganizationScope } from '../../../platform/authorization/authorization';
import type { AppEnv } from '../../../platform/http/app-env';
import { personPageOf } from '../people/person-page';
import { findPersons, type PersonRow } from '../people/person-repository';
import { itemStanding } from '../work-items/item-view';
import type { WorkItemEvidence, WorkItemRow } from '../work-items/work-item-repository';

/** A pair of possible duplicates, with its decision if it has one. */
type PairRow = WorkItemRow<'possible_duplicate'>;

const evidenceOf = (item: PairRow) => JSON.parse(item.evidenceJson) as WorkItemEvidence[];

/** The two Person IDs of a pair: the one it was raised about, then the one they may be. */
export const personIdsOf = (item: PairRow): string[] => [
  item.subjectId,
  String(evidenceOf(item)[0]?.reference.personId),
];

/** Both Persons of a pair as they stand now, in the pair's order. */
export async function pairRows(
  db: D1Database,
  scope: OrganizationScope,
  item: PairRow,
): Promise<PersonRow[]> {
  const personIds = personIdsOf(item);
  const rows = await findPersons(db, personIds, scope);
  return personIds.flatMap((id) => rows.find((row) => row.personId === id) ?? []);
}

/**
 * Both records in full, side by side (Spec #4 story 57): each is what its own person page
 * shows, so the two are compared section by section on the same facts. Nothing is said to be
 * right, and no identifier is in it: the registry holds none until #13, which brings them masked.
 */
export async function pairView(c: Context<AppEnv>, item: PairRow, rows: readonly PersonRow[]) {
  const names = await displayNamesOf(
    c.env.DB,
    [item.openedBy, item.decidedBy].filter((userId) => userId !== null),
  );
  const evidence = evidenceOf(item);
  return {
    item: itemStanding(item, names, c.var.now()),
    people: await Promise.all(
      rows.map(async (row) => ({
        handle: await c.var.handles.issue('person', row.personId),
        person: await personPageOf(c, row),
        // The record in another system they came from, as whoever raised the pair stated it.
        sourceRecord:
          evidence.find(({ reference }) => reference.personId === row.personId)?.sourceRecord ??
          null,
      })),
    ),
  };
}
