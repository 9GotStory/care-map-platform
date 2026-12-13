-- Owner: Vulnerable Person Registry (ADR-0014, ADR-0032; #9). Registry master data:
-- the subdistricts and villages of the Geographic Scope, Service Units and their
-- Service Areas. Maintained only through the registry's application service, every
-- change audited; a Service Unit is never defined in code. Synthetic until OI-23.

-- A subdistrict by its six-digit administrative code, which starts with the code of
-- the district the deployment serves (checked by the application against the
-- deployment configuration).
CREATE TABLE registry_subdistrict (
  code TEXT PRIMARY KEY CHECK (length(code) = 6 AND code NOT GLOB '*[^0-9]*'),
  name TEXT NOT NULL CHECK (length(trim(name)) > 0)
);

-- A village (หมู่บ้าน) by its eight-digit code: its subdistrict's code and its
-- two-digit number (หมู่ที่) in that subdistrict.
CREATE TABLE registry_village (
  code TEXT PRIMARY KEY,
  subdistrict_code TEXT NOT NULL REFERENCES registry_subdistrict (code),
  village_number INTEGER NOT NULL CHECK (village_number BETWEEN 1 AND 99),
  name TEXT NOT NULL CHECK (length(trim(name)) > 0),
  CHECK (code = subdistrict_code || printf('%02d', village_number))
);

-- A Service Unit (GLOSSARY): a hospital (รพ.), a subdistrict health promoting hospital
-- (รพ.สต.) or a community health station (สสช.). A Service Unit Staff role names its
-- unit by this ID. The District Health Office is not a Service Unit.
CREATE TABLE registry_service_unit (
  service_unit_id TEXT PRIMARY KEY,
  name TEXT NOT NULL CHECK (length(trim(name)) > 0),
  kind TEXT NOT NULL CHECK (kind IN (
    'hospital', 'health_promoting_hospital', 'community_health_station'
  ))
);

-- A Service Area (GLOSSARY): the villages a Service Unit normally covers. It only
-- suggests a unit and never assigns one; a village may sit in several Service Areas
-- or in none, and living outside one is never an error.
CREATE TABLE registry_service_area_village (
  service_unit_id TEXT NOT NULL REFERENCES registry_service_unit (service_unit_id),
  village_code TEXT NOT NULL REFERENCES registry_village (code),
  PRIMARY KEY (service_unit_id, village_code)
);
