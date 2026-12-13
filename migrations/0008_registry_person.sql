-- Owner: Vulnerable Person Registry (ADR-0001, ADR-0004 to ADR-0008, ADR-0014; #12).
-- A Person and the facts recorded about them at registration. Synthetic Data only
-- until the Real-Data Gate (ADR-0018, ADR-0034).
--
-- A fact is never overwritten (#1, Owned data): each is a version row with when it
-- took effect, when it was recorded, who recorded it and from what source. Every
-- table is append-only. recorded_by and assessor are User IDs, held without a key
-- to the Platform Layer's tables (ADR-0014).

-- A Person: a permanent, meaningless ID from no document (ADR-0006).
CREATE TABLE registry_person (
  person_id TEXT PRIMARY KEY,
  registered_at TEXT NOT NULL,
  registered_by TEXT NOT NULL
);

-- Person Identity: the name, the sex from a declared list, and the Date of Birth as
-- a full date, a year only or unknown; never invented (ADR-0006).
CREATE TABLE registry_person_identity_version (
  person_id TEXT NOT NULL REFERENCES registry_person (person_id),
  version INTEGER NOT NULL CHECK (version >= 1),
  full_name TEXT NOT NULL CHECK (length(trim(full_name)) > 0),
  sex TEXT NOT NULL CHECK (sex IN ('male', 'female', 'unknown')),
  birth_date_precision TEXT NOT NULL CHECK (birth_date_precision IN ('date', 'year', 'unknown')),
  birth_date TEXT,
  effective_from TEXT NOT NULL,
  recorded_at TEXT NOT NULL,
  recorded_by TEXT NOT NULL,
  source TEXT NOT NULL,
  PRIMARY KEY (person_id, version),
  CHECK (
    (birth_date_precision = 'date' AND length(birth_date) = 10)
    OR (birth_date_precision = 'year' AND length(birth_date) = 4)
    OR (birth_date_precision = 'unknown' AND birth_date IS NULL)
  )
);

-- A Recorded Age: an age as stated, with the date it was true and its source. It is
-- never turned into a Date of Birth (GLOSSARY).
CREATE TABLE registry_recorded_age_version (
  person_id TEXT NOT NULL REFERENCES registry_person (person_id),
  version INTEGER NOT NULL CHECK (version >= 1),
  age_years INTEGER NOT NULL CHECK (age_years BETWEEN 0 AND 130),
  as_of TEXT NOT NULL,
  age_source TEXT NOT NULL,
  recorded_at TEXT NOT NULL,
  recorded_by TEXT NOT NULL,
  PRIMARY KEY (person_id, version)
);

-- The Thai national ID is always answered: for now with a reason from a declared list
-- why there is no number. The number itself arrives, encrypted, with #13 (ADR-0022).
CREATE TABLE registry_national_id_answer_version (
  person_id TEXT NOT NULL REFERENCES registry_person (person_id),
  version INTEGER NOT NULL CHECK (version >= 1),
  no_number_reason TEXT NOT NULL CHECK (no_number_reason IN (
    'no_card', 'not_yet_known', 'not_thai_national', 'number_pending_entry'
  )),
  effective_from TEXT NOT NULL,
  recorded_at TEXT NOT NULL,
  recorded_by TEXT NOT NULL,
  source TEXT NOT NULL,
  PRIMARY KEY (person_id, version)
);

-- A Dwelling (ADR-0004): the address lives here, never on the Person. Its village is
-- the one named in its address; its subdistrict is that village's.
CREATE TABLE registry_dwelling (
  dwelling_id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  created_by TEXT NOT NULL
);

CREATE TABLE registry_dwelling_address_version (
  dwelling_id TEXT NOT NULL REFERENCES registry_dwelling (dwelling_id),
  version INTEGER NOT NULL CHECK (version >= 1),
  house_number TEXT NOT NULL CHECK (length(trim(house_number)) > 0),
  village_code TEXT NOT NULL REFERENCES registry_village (code),
  location_state TEXT NOT NULL CHECK (location_state IN ('none', 'unverified', 'verified')),
  effective_from TEXT NOT NULL,
  recorded_at TEXT NOT NULL,
  recorded_by TEXT NOT NULL,
  source TEXT NOT NULL,
  PRIMARY KEY (dwelling_id, version)
);

-- A Person's Primary Residence: the Dwelling they mainly live in (ADR-0004).
CREATE TABLE registry_residence_version (
  person_id TEXT NOT NULL REFERENCES registry_person (person_id),
  version INTEGER NOT NULL CHECK (version >= 1),
  dwelling_id TEXT NOT NULL REFERENCES registry_dwelling (dwelling_id),
  effective_from TEXT NOT NULL,
  recorded_at TEXT NOT NULL,
  recorded_by TEXT NOT NULL,
  source TEXT NOT NULL,
  PRIMARY KEY (person_id, version)
);

-- An ADL Assessment (ADR-0005): the total score under a versioned criteria version.
-- The Dependency Level is worked out from it and never stored as input.
CREATE TABLE registry_adl_assessment (
  assessment_id TEXT PRIMARY KEY,
  person_id TEXT NOT NULL REFERENCES registry_person (person_id),
  carried_out_on TEXT NOT NULL,
  assessor TEXT NOT NULL,
  data_source TEXT NOT NULL,
  criteria_version TEXT NOT NULL,
  total_score INTEGER NOT NULL CHECK (total_score BETWEEN 0 AND 20),
  recorded_at TEXT NOT NULL,
  recorded_by TEXT NOT NULL
);

-- A Vulnerability Membership (ADR-0001, ADR-0005): Bed-bound or Home-bound, begun from
-- the ADL Assessment that placed the Person there (OI-27: no other groups yet).
CREATE TABLE registry_vulnerability_membership_version (
  person_id TEXT NOT NULL REFERENCES registry_person (person_id),
  vulnerability_group TEXT NOT NULL CHECK (vulnerability_group IN ('bed_bound', 'home_bound')),
  version INTEGER NOT NULL CHECK (version >= 1),
  state TEXT NOT NULL CHECK (state IN ('member', 'ended')),
  assessment_id TEXT NOT NULL REFERENCES registry_adl_assessment (assessment_id),
  effective_from TEXT NOT NULL,
  recorded_at TEXT NOT NULL,
  recorded_by TEXT NOT NULL,
  PRIMARY KEY (person_id, vulnerability_group, version)
);

-- Care Responsibility (ADR-0007): the Primary Responsible Unit, or none for Unassigned.
-- The District Health Office is never the unit. It grants no access by itself.
CREATE TABLE registry_care_responsibility_version (
  person_id TEXT NOT NULL REFERENCES registry_person (person_id),
  version INTEGER NOT NULL CHECK (version >= 1),
  primary_service_unit_id TEXT REFERENCES registry_service_unit (service_unit_id),
  effective_from TEXT NOT NULL,
  recorded_at TEXT NOT NULL,
  recorded_by TEXT NOT NULL,
  source TEXT NOT NULL,
  PRIMARY KEY (person_id, version)
);

-- Registration Status and Vital Status (ADR-0008): two separate histories.
CREATE TABLE registry_registration_status_version (
  person_id TEXT NOT NULL REFERENCES registry_person (person_id),
  version INTEGER NOT NULL CHECK (version >= 1),
  status TEXT NOT NULL CHECK (status IN ('active', 'inactive', 'moved_out', 'registered_in_error')),
  reason TEXT,
  effective_from TEXT NOT NULL,
  recorded_at TEXT NOT NULL,
  recorded_by TEXT NOT NULL,
  source TEXT NOT NULL,
  PRIMARY KEY (person_id, version)
);

CREATE TABLE registry_vital_status_version (
  person_id TEXT NOT NULL REFERENCES registry_person (person_id),
  version INTEGER NOT NULL CHECK (version >= 1),
  status TEXT NOT NULL CHECK (status IN ('alive', 'deceased', 'unknown')),
  effective_from TEXT NOT NULL,
  recorded_at TEXT NOT NULL,
  recorded_by TEXT NOT NULL,
  source TEXT NOT NULL,
  PRIMARY KEY (person_id, version)
);

-- Append-only: a change is a new version, never an edit or a removal.
CREATE TRIGGER registry_person_no_update BEFORE UPDATE ON registry_person
BEGIN SELECT RAISE(ABORT, 'registry person data is append-only'); END;
CREATE TRIGGER registry_person_no_delete BEFORE DELETE ON registry_person
BEGIN SELECT RAISE(ABORT, 'registry person data is append-only'); END;
CREATE TRIGGER registry_person_identity_version_no_update BEFORE UPDATE ON registry_person_identity_version
BEGIN SELECT RAISE(ABORT, 'registry person data is append-only'); END;
CREATE TRIGGER registry_person_identity_version_no_delete BEFORE DELETE ON registry_person_identity_version
BEGIN SELECT RAISE(ABORT, 'registry person data is append-only'); END;
CREATE TRIGGER registry_recorded_age_version_no_update BEFORE UPDATE ON registry_recorded_age_version
BEGIN SELECT RAISE(ABORT, 'registry person data is append-only'); END;
CREATE TRIGGER registry_recorded_age_version_no_delete BEFORE DELETE ON registry_recorded_age_version
BEGIN SELECT RAISE(ABORT, 'registry person data is append-only'); END;
CREATE TRIGGER registry_national_id_answer_version_no_update BEFORE UPDATE ON registry_national_id_answer_version
BEGIN SELECT RAISE(ABORT, 'registry person data is append-only'); END;
CREATE TRIGGER registry_national_id_answer_version_no_delete BEFORE DELETE ON registry_national_id_answer_version
BEGIN SELECT RAISE(ABORT, 'registry person data is append-only'); END;
CREATE TRIGGER registry_dwelling_no_update BEFORE UPDATE ON registry_dwelling
BEGIN SELECT RAISE(ABORT, 'registry person data is append-only'); END;
CREATE TRIGGER registry_dwelling_no_delete BEFORE DELETE ON registry_dwelling
BEGIN SELECT RAISE(ABORT, 'registry person data is append-only'); END;
CREATE TRIGGER registry_dwelling_address_version_no_update BEFORE UPDATE ON registry_dwelling_address_version
BEGIN SELECT RAISE(ABORT, 'registry person data is append-only'); END;
CREATE TRIGGER registry_dwelling_address_version_no_delete BEFORE DELETE ON registry_dwelling_address_version
BEGIN SELECT RAISE(ABORT, 'registry person data is append-only'); END;
CREATE TRIGGER registry_residence_version_no_update BEFORE UPDATE ON registry_residence_version
BEGIN SELECT RAISE(ABORT, 'registry person data is append-only'); END;
CREATE TRIGGER registry_residence_version_no_delete BEFORE DELETE ON registry_residence_version
BEGIN SELECT RAISE(ABORT, 'registry person data is append-only'); END;
CREATE TRIGGER registry_adl_assessment_no_update BEFORE UPDATE ON registry_adl_assessment
BEGIN SELECT RAISE(ABORT, 'registry person data is append-only'); END;
CREATE TRIGGER registry_adl_assessment_no_delete BEFORE DELETE ON registry_adl_assessment
BEGIN SELECT RAISE(ABORT, 'registry person data is append-only'); END;
CREATE TRIGGER registry_vulnerability_membership_version_no_update BEFORE UPDATE ON registry_vulnerability_membership_version
BEGIN SELECT RAISE(ABORT, 'registry person data is append-only'); END;
CREATE TRIGGER registry_vulnerability_membership_version_no_delete BEFORE DELETE ON registry_vulnerability_membership_version
BEGIN SELECT RAISE(ABORT, 'registry person data is append-only'); END;
CREATE TRIGGER registry_care_responsibility_version_no_update BEFORE UPDATE ON registry_care_responsibility_version
BEGIN SELECT RAISE(ABORT, 'registry person data is append-only'); END;
CREATE TRIGGER registry_care_responsibility_version_no_delete BEFORE DELETE ON registry_care_responsibility_version
BEGIN SELECT RAISE(ABORT, 'registry person data is append-only'); END;
CREATE TRIGGER registry_registration_status_version_no_update BEFORE UPDATE ON registry_registration_status_version
BEGIN SELECT RAISE(ABORT, 'registry person data is append-only'); END;
CREATE TRIGGER registry_registration_status_version_no_delete BEFORE DELETE ON registry_registration_status_version
BEGIN SELECT RAISE(ABORT, 'registry person data is append-only'); END;
CREATE TRIGGER registry_vital_status_version_no_update BEFORE UPDATE ON registry_vital_status_version
BEGIN SELECT RAISE(ABORT, 'registry person data is append-only'); END;
CREATE TRIGGER registry_vital_status_version_no_delete BEFORE DELETE ON registry_vital_status_version
BEGIN SELECT RAISE(ABORT, 'registry person data is append-only'); END;
