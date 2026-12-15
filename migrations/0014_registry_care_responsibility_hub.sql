-- Owner: Vulnerable Person Registry (ADR-0003; #20). Transfer requests, from the
-- person page, and Supporting Care Units. Synthetic Data only until the Real-Data Gate (ADR-0018, ADR-0034).
--
-- Expand only (ADR-0028). Every table is append-only.

-- A unit's request to move the Primary Responsible Unit role to another Service Unit
-- (GLOSSARY, Transfer; Spec #4). It changes no Care Responsibility. It is pending
-- until its outcome is recorded, which is kept apart and arrives with #59. A Person's
-- requests are numbered, so two made at once cannot both be saved.
CREATE TABLE registry_transfer_request (
  request_id TEXT PRIMARY KEY,
  person_id TEXT NOT NULL REFERENCES registry_person (person_id),
  sequence INTEGER NOT NULL CHECK (sequence >= 1),
  current_service_unit_id TEXT NOT NULL REFERENCES registry_service_unit (service_unit_id),
  receiving_service_unit_id TEXT NOT NULL REFERENCES registry_service_unit (service_unit_id),
  requesting_service_unit_id TEXT NOT NULL REFERENCES registry_service_unit (service_unit_id),
  reason TEXT NOT NULL CHECK (length(trim(reason)) > 0),
  requested_at TEXT NOT NULL,
  requested_by TEXT NOT NULL,
  UNIQUE (person_id, sequence),
  CHECK (receiving_service_unit_id <> current_service_unit_id)
);

CREATE TRIGGER registry_transfer_request_no_update BEFORE UPDATE ON registry_transfer_request
BEGIN SELECT RAISE(ABORT, 'registry person data is append-only'); END;
CREATE TRIGGER registry_transfer_request_no_delete BEFORE DELETE ON registry_transfer_request
BEGIN SELECT RAISE(ABORT, 'registry person data is append-only'); END;

-- A Supporting Care Unit (GLOSSARY, ADR-0007): a Service Unit that also looks after
-- the Person, from when, until it is ended. Shown on the person page and granting no
-- access: Organization Scope reads the Care Responsibility alone (ADR-0009).
CREATE TABLE registry_supporting_care_unit (
  entry_id TEXT PRIMARY KEY,
  person_id TEXT NOT NULL REFERENCES registry_person (person_id),
  service_unit_id TEXT NOT NULL REFERENCES registry_service_unit (service_unit_id),
  effective_from TEXT NOT NULL,
  recorded_at TEXT NOT NULL,
  recorded_by TEXT NOT NULL
);

CREATE INDEX registry_supporting_care_unit_person ON registry_supporting_care_unit (person_id);

-- When a unit stopped supporting the Person. An entry is ended once.
CREATE TABLE registry_supporting_care_unit_end (
  entry_id TEXT PRIMARY KEY REFERENCES registry_supporting_care_unit (entry_id),
  effective_from TEXT NOT NULL,
  recorded_at TEXT NOT NULL,
  recorded_by TEXT NOT NULL
);

CREATE TRIGGER registry_supporting_care_unit_no_update
BEFORE UPDATE ON registry_supporting_care_unit
BEGIN SELECT RAISE(ABORT, 'registry person data is append-only'); END;
CREATE TRIGGER registry_supporting_care_unit_no_delete
BEFORE DELETE ON registry_supporting_care_unit
BEGIN SELECT RAISE(ABORT, 'registry person data is append-only'); END;
CREATE TRIGGER registry_supporting_care_unit_end_no_update
BEFORE UPDATE ON registry_supporting_care_unit_end
BEGIN SELECT RAISE(ABORT, 'registry person data is append-only'); END;
CREATE TRIGGER registry_supporting_care_unit_end_no_delete
BEFORE DELETE ON registry_supporting_care_unit_end
BEGIN SELECT RAISE(ABORT, 'registry person data is append-only'); END;
