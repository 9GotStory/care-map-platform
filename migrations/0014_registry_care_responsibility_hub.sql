-- Owner: Vulnerable Person Registry (ADR-0003; #20). Transfer requests, from the
-- person page. Synthetic Data only until the Real-Data Gate (ADR-0018, ADR-0034).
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
