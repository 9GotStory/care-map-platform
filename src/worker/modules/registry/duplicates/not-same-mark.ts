/** Marks two Persons as not the same individual, with why (Spec #4 story 58). */
export function notSameStatement(
  db: D1Database,
  mark: { personIds: readonly string[]; reason: string; at: string; by: string },
): D1PreparedStatement {
  // The pair is unordered: its IDs are kept in order, whichever was registered first.
  const [first, second] = [...mark.personIds].sort();
  return db
    .prepare(
      `INSERT INTO registry_not_same_mark (subject_kind, first_id, second_id, reason,
         decided_at, decided_by) VALUES ('person', ?, ?, ?, ?, ?)`,
    )
    .bind(first, second, mark.reason, mark.at, mark.by);
}
