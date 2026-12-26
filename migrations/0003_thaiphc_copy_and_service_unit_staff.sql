-- The read-only copy of ThaiPHC (ADR-0044): a Source Update renews it, and no screen edits it.
CREATE TABLE subdistrict (
  code TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL
);

CREATE TABLE service_unit (
  -- ThaiPHC's own code, by which a village names its unit.
  code TEXT PRIMARY KEY NOT NULL,
  five_digit_code TEXT,
  -- The code the population system states for a person.
  nine_digit_code TEXT,
  name TEXT NOT NULL
);

-- A Service Area is the villages that name the unit.
CREATE TABLE village (
  code TEXT PRIMARY KEY NOT NULL,
  subdistrict_code TEXT NOT NULL REFERENCES subdistrict (code),
  village_number INTEGER NOT NULL,
  name TEXT NOT NULL,
  -- NULL when ThaiPHC names no Service Unit for it.
  service_unit_code TEXT REFERENCES service_unit (code)
);

-- The one Service Unit of Service Unit Staff, and of nobody else. While an account names a unit, the
-- database refuses to remove it.
ALTER TABLE user_account ADD COLUMN service_unit_code TEXT REFERENCES service_unit (code)
  CHECK ((role IS 'service_unit_staff') = (service_unit_code IS NOT NULL));
