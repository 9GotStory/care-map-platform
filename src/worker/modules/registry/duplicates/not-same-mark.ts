/** A pair is unordered, so its two IDs are always kept in order, whichever was named first. */
export const pairInOrder = (personIds: readonly string[]) => [...personIds].sort();

/** Marks two Persons as not the same individual, with why (Spec #4 story 58). */
export function notSameStatement(
  db: D1Database,
  mark: { personIds: readonly string[]; reason: string; at: string; by: string },
): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO registry_not_same_mark (subject_kind, first_id, second_id, reason,
         decided_at, decided_by) VALUES ('person', ?, ?, ?, ?, ?)`,
    )
    .bind(...pairInOrder(mark.personIds), mark.reason, mark.at, mark.by);
}
