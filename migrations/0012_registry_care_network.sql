-- Owner: Vulnerable Person Registry (ADR-0003; #16). The Care Network: Caregivers
-- with their role, the Primary Caregiver, Health Volunteers and the No Caregiver
-- fact. Synthetic Data only until the Real-Data Gate (ADR-0018, ADR-0034).
--
-- Expand only (ADR-0028). Every table is append-only: a member is added once and
-- ended once, each with its Effective Time, when it was recorded and by whom.

-- A member of a Person's Care Network: a Caregiver with a role from the declared
-- list, or a Health Volunteer. Named as written, or, for a Caregiver who is in
-- the registry, linked to that Person so they are never retyped (GLOSSARY).
CREATE TABLE registry_care_network_member (
  member_id TEXT PRIMARY KEY,
  person_id TEXT NOT NULL REFERENCES registry_person (person_id),
  kind TEXT NOT NULL CHECK (kind IN ('caregiver', 'health_volunteer')),
  role TEXT,
  full_name TEXT CHECK (full_name IS NULL OR length(trim(full_name)) > 0),
  linked_person_id TEXT REFERENCES registry_person (person_id),
  effective_from TEXT NOT NULL,
  recorded_at TEXT NOT NULL,
  recorded_by TEXT NOT NULL,
  CHECK ((full_name IS NULL) <> (linked_person_id IS NULL)),
  CHECK (
    (kind = 'caregiver' AND role IS NOT NULL)
    OR (kind = 'health_volunteer' AND role IS NULL AND linked_person_id IS NULL)
  ),
  CHECK (linked_person_id IS NULL OR linked_person_id <> person_id)
);

-- The Caregiver roles, provisional until the Product Owner supplies the list
-- (Spec #1, Further Notes; Product Owner, 2026-12-15).
CREATE TRIGGER registry_care_network_member_role BEFORE INSERT ON registry_care_network_member
WHEN NEW.role IS NOT NULL AND NEW.role NOT IN (
  'spouse', 'child', 'other_relative', 'hired_caregiver', 'trained_caregiver', 'neighbour_or_other'
)
BEGIN SELECT RAISE(ABORT, 'a Caregiver role must come from the declared list'); END;

-- When a member stopped being part of the Care Network. A member is ended once.
CREATE TABLE registry_care_network_member_end (
  member_id TEXT PRIMARY KEY REFERENCES registry_care_network_member (member_id),
  effective_from TEXT NOT NULL,
  recorded_at TEXT NOT NULL,
  recorded_by TEXT NOT NULL
);

CREATE TRIGGER registry_care_network_member_no_update BEFORE UPDATE ON registry_care_network_member
BEGIN SELECT RAISE(ABORT, 'registry person data is append-only'); END;
CREATE TRIGGER registry_care_network_member_no_delete BEFORE DELETE ON registry_care_network_member
BEGIN SELECT RAISE(ABORT, 'registry person data is append-only'); END;
CREATE TRIGGER registry_care_network_member_end_no_update
BEFORE UPDATE ON registry_care_network_member_end
BEGIN SELECT RAISE(ABORT, 'registry person data is append-only'); END;
CREATE TRIGGER registry_care_network_member_end_no_delete
BEFORE DELETE ON registry_care_network_member_end
BEGIN SELECT RAISE(ABORT, 'registry person data is append-only'); END;

-- The established fact that there is none (#1 stories 107, 108): No Caregiver, and
-- for Medical Device Dependency, No Device. Each is told apart from nothing having
-- been recorded. A version 'none' states it; 'withdrawn' ends it, as adding a
-- Caregiver or a device does.
CREATE TABLE registry_none_fact_version (
  person_id TEXT NOT NULL REFERENCES registry_person (person_id),
  subject TEXT NOT NULL CHECK (subject IN ('caregiver', 'device')),
  version INTEGER NOT NULL CHECK (version >= 1),
  state TEXT NOT NULL CHECK (state IN ('none', 'withdrawn')),
  effective_from TEXT NOT NULL,
  recorded_at TEXT NOT NULL,
  recorded_by TEXT NOT NULL,
  PRIMARY KEY (person_id, subject, version)
);

CREATE TRIGGER registry_none_fact_version_no_update BEFORE UPDATE ON registry_none_fact_version
BEGIN SELECT RAISE(ABORT, 'registry person data is append-only'); END;
CREATE TRIGGER registry_none_fact_version_no_delete BEFORE DELETE ON registry_none_fact_version
BEGIN SELECT RAISE(ABORT, 'registry person data is append-only'); END;

-- The Primary Caregiver (GLOSSARY): at most one, the Caregiver this version names.
-- A Caregiver who has ended is no longer primary, so ending them leaves none.
CREATE TABLE registry_primary_caregiver_version (
  person_id TEXT NOT NULL REFERENCES registry_person (person_id),
  version INTEGER NOT NULL CHECK (version >= 1),
  member_id TEXT NOT NULL REFERENCES registry_care_network_member (member_id),
  effective_from TEXT NOT NULL,
  recorded_at TEXT NOT NULL,
  recorded_by TEXT NOT NULL,
  PRIMARY KEY (person_id, version)
);

CREATE TRIGGER registry_primary_caregiver_version_no_update
BEFORE UPDATE ON registry_primary_caregiver_version
BEGIN SELECT RAISE(ABORT, 'registry person data is append-only'); END;
CREATE TRIGGER registry_primary_caregiver_version_no_delete
BEFORE DELETE ON registry_primary_caregiver_version
BEGIN SELECT RAISE(ABORT, 'registry person data is append-only'); END;

-- A Medical Device Dependency (GLOSSARY): a device from the declared list the
-- Person relies on, from when, until it is ended. No Device is the "none" fact
-- above, with subject 'device'.
CREATE TABLE registry_device_dependency (
  entry_id TEXT PRIMARY KEY,
  person_id TEXT NOT NULL REFERENCES registry_person (person_id),
  device TEXT NOT NULL,
  effective_from TEXT NOT NULL,
  recorded_at TEXT NOT NULL,
  recorded_by TEXT NOT NULL
);

-- The declared device list, provisional until the Product Owner supplies it (Spec
-- #1, Further Notes; Product Owner, 2026-12-15).
CREATE TRIGGER registry_device_dependency_device BEFORE INSERT ON registry_device_dependency
WHEN NEW.device NOT IN (
  'oxygen_concentrator', 'oxygen_cylinder', 'home_ventilator', 'suction_machine',
  'air_mattress', 'feeding_tube', 'tracheostomy', 'peritoneal_dialysis', 'other'
)
BEGIN SELECT RAISE(ABORT, 'a Medical Device Dependency must come from the declared list'); END;

-- When the Person stopped relying on the device. An entry is ended once.
CREATE TABLE registry_device_dependency_end (
  entry_id TEXT PRIMARY KEY REFERENCES registry_device_dependency (entry_id),
  effective_from TEXT NOT NULL,
  recorded_at TEXT NOT NULL,
  recorded_by TEXT NOT NULL
);

CREATE TRIGGER registry_device_dependency_no_update BEFORE UPDATE ON registry_device_dependency
BEGIN SELECT RAISE(ABORT, 'registry person data is append-only'); END;
CREATE TRIGGER registry_device_dependency_no_delete BEFORE DELETE ON registry_device_dependency
BEGIN SELECT RAISE(ABORT, 'registry person data is append-only'); END;
CREATE TRIGGER registry_device_dependency_end_no_update
BEFORE UPDATE ON registry_device_dependency_end
BEGIN SELECT RAISE(ABORT, 'registry person data is append-only'); END;
CREATE TRIGGER registry_device_dependency_end_no_delete
BEFORE DELETE ON registry_device_dependency_end
BEGIN SELECT RAISE(ABORT, 'registry person data is append-only'); END;

-- A contact number (#1 story 109): the Person's own, or one of a Caregiver or
-- Health Volunteer named as written. A linked Caregiver's numbers are their own
-- Person's, never retyped. Kept as digits only, a Thai number from 0. Shown only
-- under Field-level Access to contact numbers (ADR-0009).
CREATE TABLE registry_contact_number (
  number_id TEXT PRIMARY KEY,
  person_id TEXT NOT NULL REFERENCES registry_person (person_id),
  member_id TEXT REFERENCES registry_care_network_member (member_id),
  number TEXT NOT NULL CHECK (
    number GLOB '0[0-9]*' AND number NOT GLOB '*[^0-9]*' AND length(number) BETWEEN 9 AND 10
  ),
  effective_from TEXT NOT NULL,
  recorded_at TEXT NOT NULL,
  recorded_by TEXT NOT NULL
);

-- When a number stopped being in use. A number is ended once.
CREATE TABLE registry_contact_number_end (
  number_id TEXT PRIMARY KEY REFERENCES registry_contact_number (number_id),
  effective_from TEXT NOT NULL,
  recorded_at TEXT NOT NULL,
  recorded_by TEXT NOT NULL
);

CREATE TRIGGER registry_contact_number_no_update BEFORE UPDATE ON registry_contact_number
BEGIN SELECT RAISE(ABORT, 'registry person data is append-only'); END;
CREATE TRIGGER registry_contact_number_no_delete BEFORE DELETE ON registry_contact_number
BEGIN SELECT RAISE(ABORT, 'registry person data is append-only'); END;
CREATE TRIGGER registry_contact_number_end_no_update BEFORE UPDATE ON registry_contact_number_end
BEGIN SELECT RAISE(ABORT, 'registry person data is append-only'); END;
CREATE TRIGGER registry_contact_number_end_no_delete BEFORE DELETE ON registry_contact_number_end
BEGIN SELECT RAISE(ABORT, 'registry person data is append-only'); END;
