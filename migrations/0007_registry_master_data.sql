-- Owner: Vulnerable Person Registry (ADR-0014, ADR-0032; #9). Registry master data:
-- the subdistricts and villages of the Geographic Scope, Service Units and their
-- Service Areas. Maintained only through the registry's application service, every
-- change audited; a Service Unit is never defined in code. Synthetic until OI-23.
--
-- Nothing here is overwritten (#1, Owned data): each thing has a row for what never
-- changes (its code) and a version row for each state it has been in. A change adds
-- the next version; the current state is the latest one. Every table is append-only.
-- recorded_by is a User ID, held without a key to the Platform Layer's tables.

-- A subdistrict by its six-digit administrative code, which starts with the code of
-- the district the deployment serves (checked by the application against the
-- deployment configuration).
CREATE TABLE registry_subdistrict (
  code TEXT PRIMARY KEY CHECK (length(code) = 6 AND code NOT GLOB '*[^0-9]*')
);

CREATE TABLE registry_subdistrict_version (
  code TEXT NOT NULL REFERENCES registry_subdistrict (code),
  version INTEGER NOT NULL CHECK (version >= 1),
  name TEXT NOT NULL CHECK (length(trim(name)) > 0),
  effective_from TEXT NOT NULL,
  recorded_at TEXT NOT NULL,
  recorded_by TEXT NOT NULL,
  PRIMARY KEY (code, version)
);

-- A village (หมู่บ้าน) by its eight-digit code: its subdistrict's code and its
-- two-digit number (หมู่ที่) in that subdistrict.
CREATE TABLE registry_village (
  code TEXT PRIMARY KEY,
  subdistrict_code TEXT NOT NULL REFERENCES registry_subdistrict (code),
  village_number INTEGER NOT NULL CHECK (village_number BETWEEN 1 AND 99),
  CHECK (code = subdistrict_code || printf('%02d', village_number))
);

CREATE TABLE registry_village_version (
  code TEXT NOT NULL REFERENCES registry_village (code),
  version INTEGER NOT NULL CHECK (version >= 1),
  name TEXT NOT NULL CHECK (length(trim(name)) > 0),
  effective_from TEXT NOT NULL,
  recorded_at TEXT NOT NULL,
  recorded_by TEXT NOT NULL,
  PRIMARY KEY (code, version)
);

-- A Service Unit (GLOSSARY): a hospital (รพ.), a subdistrict health promoting hospital
-- (รพ.สต.) or a community health station (สสช.). A Service Unit Staff role names its
-- unit by this ID. The District Health Office is not a Service Unit.
CREATE TABLE registry_service_unit (
  service_unit_id TEXT PRIMARY KEY
);

CREATE TABLE registry_service_unit_version (
  service_unit_id TEXT NOT NULL REFERENCES registry_service_unit (service_unit_id),
  version INTEGER NOT NULL CHECK (version >= 1),
  name TEXT NOT NULL CHECK (length(trim(name)) > 0),
  kind TEXT NOT NULL CHECK (kind IN (
    'hospital', 'health_promoting_hospital', 'community_health_station'
  )),
  effective_from TEXT NOT NULL,
  recorded_at TEXT NOT NULL,
  recorded_by TEXT NOT NULL,
  PRIMARY KEY (service_unit_id, version)
);

-- A Service Area (GLOSSARY): the villages a Service Unit normally covers. It only
-- suggests a unit and never assigns one; a village may sit in several Service Areas
-- or in none, and living outside one is never an error. A unit with no version has
-- no Service Area yet.
CREATE TABLE registry_service_area_version (
  service_unit_id TEXT NOT NULL REFERENCES registry_service_unit (service_unit_id),
  version INTEGER NOT NULL CHECK (version >= 1),
  effective_from TEXT NOT NULL,
  recorded_at TEXT NOT NULL,
  recorded_by TEXT NOT NULL,
  PRIMARY KEY (service_unit_id, version)
);

CREATE TABLE registry_service_area_village (
  service_unit_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  village_code TEXT NOT NULL REFERENCES registry_village (code),
  PRIMARY KEY (service_unit_id, version, village_code),
  FOREIGN KEY (service_unit_id, version)
    REFERENCES registry_service_area_version (service_unit_id, version)
);

-- Append-only: a change is a new version, never an edit or a removal.
CREATE TRIGGER registry_subdistrict_no_update BEFORE UPDATE ON registry_subdistrict
BEGIN SELECT RAISE(ABORT, 'registry master data is append-only'); END;
CREATE TRIGGER registry_subdistrict_no_delete BEFORE DELETE ON registry_subdistrict
BEGIN SELECT RAISE(ABORT, 'registry master data is append-only'); END;
CREATE TRIGGER registry_subdistrict_version_no_update BEFORE UPDATE ON registry_subdistrict_version
BEGIN SELECT RAISE(ABORT, 'registry master data is append-only'); END;
CREATE TRIGGER registry_subdistrict_version_no_delete BEFORE DELETE ON registry_subdistrict_version
BEGIN SELECT RAISE(ABORT, 'registry master data is append-only'); END;
CREATE TRIGGER registry_village_no_update BEFORE UPDATE ON registry_village
BEGIN SELECT RAISE(ABORT, 'registry master data is append-only'); END;
CREATE TRIGGER registry_village_no_delete BEFORE DELETE ON registry_village
BEGIN SELECT RAISE(ABORT, 'registry master data is append-only'); END;
CREATE TRIGGER registry_village_version_no_update BEFORE UPDATE ON registry_village_version
BEGIN SELECT RAISE(ABORT, 'registry master data is append-only'); END;
CREATE TRIGGER registry_village_version_no_delete BEFORE DELETE ON registry_village_version
BEGIN SELECT RAISE(ABORT, 'registry master data is append-only'); END;
CREATE TRIGGER registry_service_unit_no_update BEFORE UPDATE ON registry_service_unit
BEGIN SELECT RAISE(ABORT, 'registry master data is append-only'); END;
CREATE TRIGGER registry_service_unit_no_delete BEFORE DELETE ON registry_service_unit
BEGIN SELECT RAISE(ABORT, 'registry master data is append-only'); END;
CREATE TRIGGER registry_service_unit_version_no_update BEFORE UPDATE ON registry_service_unit_version
BEGIN SELECT RAISE(ABORT, 'registry master data is append-only'); END;
CREATE TRIGGER registry_service_unit_version_no_delete BEFORE DELETE ON registry_service_unit_version
BEGIN SELECT RAISE(ABORT, 'registry master data is append-only'); END;
CREATE TRIGGER registry_service_area_version_no_update BEFORE UPDATE ON registry_service_area_version
BEGIN SELECT RAISE(ABORT, 'registry master data is append-only'); END;
CREATE TRIGGER registry_service_area_version_no_delete BEFORE DELETE ON registry_service_area_version
BEGIN SELECT RAISE(ABORT, 'registry master data is append-only'); END;
CREATE TRIGGER registry_service_area_village_no_update BEFORE UPDATE ON registry_service_area_village
BEGIN SELECT RAISE(ABORT, 'registry master data is append-only'); END;
CREATE TRIGGER registry_service_area_village_no_delete BEFORE DELETE ON registry_service_area_village
BEGIN SELECT RAISE(ABORT, 'registry master data is append-only'); END;
