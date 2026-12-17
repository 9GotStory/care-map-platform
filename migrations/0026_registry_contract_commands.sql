-- Owner: Vulnerable Person Registry (ADR-0002, ADR-0013, ADR-0014; #114). What a Feature Module
-- asks the registry to record through its Public Contract. Synthetic Data only until the
-- Real-Data Gate (ADR-0018, ADR-0034).

-- A temporary reason for being in the registry, such as being found during a Flood Event
-- (GLOSSARY: Emergency Enrollment): the Module that gave it, and its event by an opaque
-- reference the registry never reads, so no foreign key leads out of the registry.
CREATE TABLE registry_temporary_reason (
  person_id TEXT NOT NULL REFERENCES registry_person (person_id),
  module_id TEXT NOT NULL,
  event_reference TEXT NOT NULL CHECK (length(trim(event_reference)) > 0),
  effective_from TEXT NOT NULL,
  recorded_at TEXT NOT NULL,
  recorded_by TEXT NOT NULL,
  PRIMARY KEY (person_id, module_id, event_reference)
);

-- The end of one, at most one, always with why. It removes nothing: a Person no membership and
-- no other temporary reason explains goes to Registration Review (GLOSSARY).
CREATE TABLE registry_temporary_reason_end (
  person_id TEXT NOT NULL,
  module_id TEXT NOT NULL,
  event_reference TEXT NOT NULL,
  reason TEXT NOT NULL CHECK (length(trim(reason)) > 0),
  effective_from TEXT NOT NULL,
  recorded_at TEXT NOT NULL,
  recorded_by TEXT NOT NULL,
  PRIMARY KEY (person_id, module_id, event_reference),
  FOREIGN KEY (person_id, module_id, event_reference)
    REFERENCES registry_temporary_reason (person_id, module_id, event_reference)
);

-- A Module's request that a Person belong to a Vulnerability Group, and what the registry decided
-- (ADR-0002): by its own rule and at once, so a request is never left open. The groups are those
-- of migration 0008; assessment_id is the Current Assessment it was decided on, if there was one.
CREATE TABLE registry_membership_request (
  request_id TEXT PRIMARY KEY,
  person_id TEXT NOT NULL REFERENCES registry_person (person_id),
  vulnerability_group TEXT NOT NULL CHECK (vulnerability_group IN ('bed_bound', 'home_bound')),
  module_id TEXT NOT NULL,
  outcome TEXT NOT NULL CHECK (outcome IN ('granted', 'declined')),
  assessment_id TEXT REFERENCES registry_adl_assessment (assessment_id),
  requested_at TEXT NOT NULL,
  requested_by TEXT NOT NULL,
  CHECK (outcome = 'declined' OR assessment_id IS NOT NULL)
);

-- Held by the database, as for a membership itself (BEH-014; migration 0023): no request is
-- decided for a Person who is Deceased, however close together the two are saved.
CREATE TRIGGER registry_membership_request_not_after_death
BEFORE INSERT ON registry_membership_request
WHEN (SELECT status FROM registry_vital_status_version WHERE person_id = NEW.person_id
       ORDER BY version DESC LIMIT 1) = 'deceased'
BEGIN SELECT RAISE(ABORT, 'nothing begins for a deceased person'); END;

-- Append-only, as every fact about a Person is.
CREATE TRIGGER registry_temporary_reason_no_update BEFORE UPDATE ON registry_temporary_reason
BEGIN SELECT RAISE(ABORT, 'registry person data is append-only'); END;
CREATE TRIGGER registry_temporary_reason_no_delete BEFORE DELETE ON registry_temporary_reason
BEGIN SELECT RAISE(ABORT, 'registry person data is append-only'); END;
CREATE TRIGGER registry_membership_request_no_update BEFORE UPDATE ON registry_membership_request
BEGIN SELECT RAISE(ABORT, 'registry person data is append-only'); END;
CREATE TRIGGER registry_membership_request_no_delete BEFORE DELETE ON registry_membership_request
BEGIN SELECT RAISE(ABORT, 'registry person data is append-only'); END;
CREATE TRIGGER registry_temporary_reason_end_no_update
BEFORE UPDATE ON registry_temporary_reason_end
BEGIN SELECT RAISE(ABORT, 'registry person data is append-only'); END;
CREATE TRIGGER registry_temporary_reason_end_no_delete
BEFORE DELETE ON registry_temporary_reason_end
BEGIN SELECT RAISE(ABORT, 'registry person data is append-only'); END;
