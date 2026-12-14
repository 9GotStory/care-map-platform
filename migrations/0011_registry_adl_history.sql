-- Owner: Vulnerable Person Registry (ADR-0005; #15). ADL Assessments recorded after
-- registration: who assessed, and where the assessment came from. Synthetic Data
-- only until the Real-Data Gate (ADR-0018, ADR-0034).
--
-- Expand only (ADR-0028): every assessment written before this migration was
-- assessed by the registering account, so 'account' is its kind.

-- Who assessed (Product Owner, 2026-12-14): a Care Map account, whose User ID is in
-- `assessor`, or a person named as written there (a nurse of another unit, a
-- paper record), when the assessor has no account.
ALTER TABLE registry_adl_assessment
  ADD COLUMN assessor_kind TEXT NOT NULL DEFAULT 'account'
  CHECK (assessor_kind IN ('account', 'named'));

-- Where it came from, from the declared list (Product Owner, 2026-12-14): staff
-- choose a home visit, the service unit or an existing record; a registration
-- records `registration` (#12); `import` is kept for Import Profiles (ADR-0033).
CREATE TRIGGER registry_adl_assessment_data_source BEFORE INSERT ON registry_adl_assessment
WHEN NEW.data_source NOT IN (
  'registration', 'home_visit', 'at_service_unit', 'existing_record', 'import'
)
BEGIN SELECT RAISE(ABORT, 'an ADL data source must come from the declared list'); END;

-- An ADL Assessment recorded in error (#1 story 99): marked by its recorder on the
-- day it was recorded, or by District Health Office Staff, always with a reason.
-- It then stops counting and nothing of it is edited; a new one is recorded. An
-- assessment is marked once.
CREATE TABLE registry_adl_assessment_error (
  assessment_id TEXT PRIMARY KEY REFERENCES registry_adl_assessment (assessment_id),
  reason TEXT NOT NULL CHECK (length(trim(reason)) > 0),
  recorded_at TEXT NOT NULL,
  recorded_by TEXT NOT NULL
);

CREATE TRIGGER registry_adl_assessment_error_no_update
BEFORE UPDATE ON registry_adl_assessment_error
BEGIN SELECT RAISE(ABORT, 'registry person data is append-only'); END;
CREATE TRIGGER registry_adl_assessment_error_no_delete
BEFORE DELETE ON registry_adl_assessment_error
BEGIN SELECT RAISE(ABORT, 'registry person data is append-only'); END;
