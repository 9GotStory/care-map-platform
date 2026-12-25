import type { RecordedMoment } from '../../../platform/accounts/recorded-stamp';

/** One item issued to a Dwelling, under the enrollment of the Person it was issued for. */
export interface IssuedEquipment {
  equipmentId: string;
  enrollmentId: string;
  /** As it was recorded: a Dwelling merged away since keeps its ID here. */
  dwellingId: string;
  kind: string;
  kindsVersion: string;
  issued: RecordedMoment;
  /** Null while it is still out. */
  returned: RecordedMoment | null;
}

interface EquipmentRow {
  equipmentId: string;
  enrollmentId: string;
  dwellingId: string;
  kind: string;
  kindsVersion: string;
  issuedAt: string;
  issueEnteredAt: string;
  issuedBy: string;
  issueServiceUnitId: string | null;
  returnedAt: string | null;
  returnEnteredAt: string | null;
  returnedBy: string | null;
  returnServiceUnitId: string | null;
}

/** A row returned has all of these, as the table checks; one still out has none. */
function returnOf(row: EquipmentRow): IssuedEquipment['returned'] {
  const { returnedAt, returnEnteredAt, returnedBy, returnServiceUnitId } = row;
  if (returnedAt === null || returnEnteredAt === null || returnedBy === null) return null;
  return {
    effectiveAt: returnedAt,
    enteredAt: returnEnteredAt,
    enteredBy: returnedBy,
    serviceUnitId: returnServiceUnitId,
  };
}

/** Everything issued under any enrollment of this Person, the latest first. */
export async function equipmentIssuedFor(
  db: D1Database,
  personId: string,
): Promise<IssuedEquipment[]> {
  const { results } = await db
    .prepare(
      `SELECT q.equipment_id AS equipmentId, q.enrollment_id AS enrollmentId,
              q.dwelling_id AS dwellingId, q.kind, q.kinds_version AS kindsVersion,
              q.issued_at AS issuedAt, q.issue_entered_at AS issueEnteredAt,
              q.issued_by AS issuedBy, q.issue_service_unit_id AS issueServiceUnitId,
              q.returned_at AS returnedAt, q.return_entered_at AS returnEnteredAt,
              q.returned_by AS returnedBy, q.return_service_unit_id AS returnServiceUnitId
         FROM pm25_issued_equipment q JOIN pm25_enrollment e USING (enrollment_id)
        WHERE e.person_id = ?
        ORDER BY q.issued_at DESC, q.issue_entered_at DESC, q.equipment_id`,
    )
    .bind(personId)
    .all<EquipmentRow>();
  return results.map((row) => ({
    equipmentId: row.equipmentId,
    enrollmentId: row.enrollmentId,
    dwellingId: row.dwellingId,
    kind: row.kind,
    kindsVersion: row.kindsVersion,
    issued: {
      effectiveAt: row.issuedAt,
      enteredAt: row.issueEnteredAt,
      enteredBy: row.issuedBy,
      serviceUnitId: row.issueServiceUnitId,
    },
    returned: returnOf(row),
  }));
}

/** Records one item as issued; the database refuses it when the enrollment has ended by then. */
export const issueStatement = (
  db: D1Database,
  {
    equipmentId,
    enrollmentId,
    dwellingId,
    kind,
    kindsVersion,
    issued,
  }: Omit<IssuedEquipment, 'returned'>,
): D1PreparedStatement =>
  db
    .prepare(
      `INSERT INTO pm25_issued_equipment (equipment_id, enrollment_id, dwelling_id, kind,
         kinds_version, issued_at, issue_entered_at, issued_by, issue_service_unit_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      equipmentId,
      enrollmentId,
      dwellingId,
      kind,
      kindsVersion,
      issued.effectiveAt,
      issued.enteredAt,
      issued.enteredBy,
      issued.serviceUnitId,
    );

/** Records its return; the database refuses it whole when another request already did. */
export const returnStatement = (
  db: D1Database,
  equipmentId: string,
  returned: RecordedMoment,
): D1PreparedStatement =>
  db
    .prepare(
      `UPDATE pm25_issued_equipment
          SET returned_at = ?, return_entered_at = ?, returned_by = ?, return_service_unit_id = ?
        WHERE equipment_id = ?`,
    )
    .bind(
      returned.effectiveAt,
      returned.enteredAt,
      returned.enteredBy,
      returned.serviceUnitId,
      equipmentId,
    );
