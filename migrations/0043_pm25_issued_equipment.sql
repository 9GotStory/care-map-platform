-- Owner: PM2.5 (ADR-0004, ADR-0014; #50). Equipment lent to the Dwelling of a Person under
-- Individual Monitoring, such as an air purifier: one row for each item. It is the Module's own
-- record and is never written to the registry's Dwelling. Synthetic Data only (ADR-0018).
--
-- Expand only (ADR-0028). The Dwelling and the Service Units are named by their IDs, held
-- without a key to the registry's tables; the Person is named only by the enrollment it was
-- issued under. The kind is held to the declared list by the Module, which the Product Owner may
-- extend, so the database checks only that one is there.
CREATE TABLE pm25_issued_equipment (
  equipment_id TEXT PRIMARY KEY,
  enrollment_id TEXT NOT NULL REFERENCES pm25_enrollment (enrollment_id),
  dwelling_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (length(trim(kind)) > 0),
  -- The version of the declared list the kind was chosen from.
  kinds_version TEXT NOT NULL CHECK (length(trim(kinds_version)) > 0),
  -- Each Effective Time is kept apart from when it was entered. The Service Unit is the one it
  -- was recorded for; none when the District Health Office recorded it.
  issued_at TEXT NOT NULL,
  issue_entered_at TEXT NOT NULL,
  issued_by TEXT NOT NULL,
  issue_service_unit_id TEXT,
  returned_at TEXT,
  return_entered_at TEXT,
  returned_by TEXT,
  return_service_unit_id TEXT,
  CHECK (issued_at <= issue_entered_at),
  CHECK (returned_at IS NULL OR (issued_at <= returned_at AND returned_at <= return_entered_at)),
  CHECK ((returned_at IS NULL) = (return_entered_at IS NULL)),
  CHECK ((returned_at IS NULL) = (returned_by IS NULL)),
  CHECK (returned_at IS NOT NULL OR return_service_unit_id IS NULL)
);
CREATE INDEX pm25_issued_equipment_by_enrollment ON pm25_issued_equipment (enrollment_id);

-- Issued only while the Person is under Individual Monitoring, whatever ends it at the same time.
CREATE TRIGGER pm25_issued_equipment_while_enrolled BEFORE INSERT ON pm25_issued_equipment
WHEN NOT EXISTS (SELECT 1 FROM pm25_enrollment
                  WHERE enrollment_id = NEW.enrollment_id AND ended_at IS NULL)
BEGIN SELECT RAISE(ABORT, 'equipment is issued only under a PM2.5 enrollment in effect'); END;

-- A record changes once, by the return; how the equipment was issued is never rewritten.
CREATE TRIGGER pm25_issued_equipment_returned_once BEFORE UPDATE ON pm25_issued_equipment
WHEN OLD.returned_at IS NOT NULL
BEGIN SELECT RAISE(ABORT, 'the issued equipment was already returned'); END;
CREATE TRIGGER pm25_issued_equipment_issue_kept BEFORE UPDATE ON pm25_issued_equipment
WHEN NEW.equipment_id <> OLD.equipment_id
  OR NEW.enrollment_id <> OLD.enrollment_id
  OR NEW.dwelling_id <> OLD.dwelling_id
  OR NEW.kind <> OLD.kind
  OR NEW.kinds_version <> OLD.kinds_version
  OR NEW.issued_at <> OLD.issued_at
  OR NEW.issue_entered_at <> OLD.issue_entered_at
  OR NEW.issued_by <> OLD.issued_by
  OR NEW.issue_service_unit_id IS NOT OLD.issue_service_unit_id
BEGIN SELECT RAISE(ABORT, 'how equipment was issued is never changed'); END;
