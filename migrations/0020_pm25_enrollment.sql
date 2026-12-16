-- Owner: PM2.5 (ADR-0014, ADR-0024; #44). Individual Monitoring: the Module's enrollment of a
-- Person. Synthetic Data only (ADR-0018).
--
-- Expand only (ADR-0028). Persons, Service Units and the registry's records are named by
-- their IDs, held without a key to the registry's tables. The registry fact that met the
-- criteria is cited by reference only, and no diagnosis is asked for; the end reason is free
-- text, so it may say something of health and is protected as health data.
CREATE TABLE pm25_enrollment (
  enrollment_id TEXT PRIMARY KEY,
  person_id TEXT NOT NULL,
  -- The version of the Enrollment Criteria the Person was enrolled under.
  criteria_version TEXT NOT NULL,
  -- The registry fact cited: what kind of record it is, and which. Criteria may accept more
  -- kinds than the Medical Device Dependency entry the first ones do (Spec #3).
  reason_kind TEXT NOT NULL CHECK (length(trim(reason_kind)) > 0),
  reason_reference TEXT NOT NULL CHECK (length(trim(reason_reference)) > 0),
  -- Each Effective Time is kept apart from when it was entered. The Service Unit is the one it
  -- was recorded for; none when the District Health Office recorded it.
  started_at TEXT NOT NULL,
  start_entered_at TEXT NOT NULL,
  started_by TEXT NOT NULL,
  start_service_unit_id TEXT,
  ended_at TEXT,
  end_entered_at TEXT,
  ended_by TEXT,
  end_service_unit_id TEXT,
  end_reason TEXT CHECK (length(trim(end_reason)) > 0),
  CHECK (started_at <= start_entered_at),
  CHECK (ended_at IS NULL OR (started_at <= ended_at AND ended_at <= end_entered_at)),
  CHECK ((ended_at IS NULL) = (end_entered_at IS NULL)),
  CHECK ((ended_at IS NULL) = (ended_by IS NULL)),
  CHECK ((ended_at IS NULL) = (end_reason IS NULL)),
  CHECK (ended_at IS NOT NULL OR end_service_unit_id IS NULL)
);
CREATE INDEX pm25_enrollment_by_person ON pm25_enrollment (person_id);
-- A Person is enrolled once at a time, whatever two requests do at once.
CREATE UNIQUE INDEX pm25_enrollment_one_at_a_time ON pm25_enrollment (person_id)
  WHERE ended_at IS NULL;

-- An enrollment changes once, by ending; how it began is never rewritten.
CREATE TRIGGER pm25_enrollment_ends_once BEFORE UPDATE ON pm25_enrollment
WHEN OLD.ended_at IS NOT NULL
BEGIN SELECT RAISE(ABORT, 'the PM2.5 enrollment was already ended'); END;
CREATE TRIGGER pm25_enrollment_start_kept BEFORE UPDATE ON pm25_enrollment
WHEN NEW.enrollment_id <> OLD.enrollment_id
  OR NEW.person_id <> OLD.person_id
  OR NEW.criteria_version <> OLD.criteria_version
  OR NEW.reason_kind <> OLD.reason_kind
  OR NEW.reason_reference <> OLD.reason_reference
  OR NEW.started_at <> OLD.started_at
  OR NEW.start_entered_at <> OLD.start_entered_at
  OR NEW.started_by <> OLD.started_by
  OR NEW.start_service_unit_id IS NOT OLD.start_service_unit_id
BEGIN SELECT RAISE(ABORT, 'how a PM2.5 enrollment began is never changed'); END;
