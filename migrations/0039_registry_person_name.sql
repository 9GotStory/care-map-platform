-- Owner: Vulnerable Person Registry (ADR-0006, ADR-0014; #110). A Person Name in three
-- parts (GLOSSARY), and where it stands in Thai dictionary order. Synthetic Data only (ADR-0018).
--
-- Expand only (ADR-0014): full_name is still written, composed from the parts, for whoever
-- reads it. A name recorded before this migration has none of these, and nothing splits it:
-- its parts are for a person to record, once Correct Identity is built (#18).

-- Always present where a name was recorded in parts.
ALTER TABLE registry_person_identity_version ADD COLUMN given_name TEXT
  CHECK (length(trim(given_name)) > 0);
-- A part that is not known is left empty, and never invented.
ALTER TABLE registry_person_identity_version ADD COLUMN name_title TEXT
  CHECK (name_title IS NULL OR given_name IS NOT NULL);
ALTER TABLE registry_person_identity_version ADD COLUMN family_name TEXT
  CHECK (family_name IS NULL OR (given_name IS NOT NULL AND length(trim(family_name)) > 0));
-- Worked out when the name is recorded, since D1 has no Thai collation
-- (src/shared/modules/person-name.ts).
ALTER TABLE registry_person_identity_version ADD COLUMN name_sort_key TEXT
  CHECK ((name_sort_key IS NULL) = (given_name IS NULL));

-- The declared list (src/shared/schemas/person.ts). A trigger, so that a later list replaces
-- the trigger alone.
CREATE TRIGGER registry_person_identity_version_name_title BEFORE INSERT ON registry_person_identity_version
WHEN NEW.name_title IS NOT NULL AND NEW.name_title NOT IN (
  'nai', 'nang', 'nangsao', 'dekchai', 'dekying'
)
BEGIN SELECT RAISE(ABORT, 'a Name Title must come from the declared list'); END;
