import { batchesOf, type ListReader } from '../registry/public-contract';

/**
 * The Person IDs Flood's rows about some Persons may be recorded under, each with the Person it
 * leads to now: the ID that stands, and those merged into it (BEH-018). A row keeps the ID it
 * was recorded under, so it is looked for under all of them and answered for the one that stands.
 */
export type CanonicalByRecordedId = ReadonlyMap<string, string>;

/** Those of the Persons with these Canonical Person IDs whom this reader reaches. */
export async function recordedIdsOf(
  { registry, context }: Pick<ListReader, 'registry' | 'context'>,
  personIds: readonly string[],
): Promise<CanonicalByRecordedId> {
  const answers = await Promise.all(
    batchesOf(personIds).map((batch) => registry.recordedPersonIds(context, { personIds: batch })),
  );
  return new Map(
    answers
      .flat()
      .flatMap(({ personId, recordedIds }) => recordedIds.map((id) => [id, personId] as const)),
  );
}

/** What was read under these IDs, each row about the Person its ID leads to. */
export const byCanonicalId = <Row extends { personId: string }>(
  rows: readonly Row[],
  ids: CanonicalByRecordedId,
): Row[] => rows.map((row) => ({ ...row, personId: ids.get(row.personId) ?? row.personId }));
