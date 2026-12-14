-- Owner: Vulnerable Person Registry (ADR-0004, ADR-0031; #17). A Dwelling's location
-- and how far to trust it, and the Data Quality Review items the village check raises.
-- Synthetic Data only until the Real-Data Gate (ADR-0018, ADR-0034).
--
-- Expand only (ADR-0028): nullable columns on the address version, so every version
-- written before this migration stays valid as one with no location.

-- The position of the Dwelling in degrees (WGS 84), and for a verified location the
-- accuracy the device reported, in metres. None has no position; unverified (a pin
-- placed on a map) has no accuracy.
ALTER TABLE registry_dwelling_address_version ADD COLUMN latitude REAL;
ALTER TABLE registry_dwelling_address_version ADD COLUMN longitude REAL;
ALTER TABLE registry_dwelling_address_version ADD COLUMN accuracy_m REAL;

CREATE TRIGGER registry_dwelling_address_version_location BEFORE INSERT
ON registry_dwelling_address_version
WHEN NOT (
  (NEW.location_state = 'none'
    AND NEW.latitude IS NULL AND NEW.longitude IS NULL AND NEW.accuracy_m IS NULL)
  OR (NEW.location_state = 'unverified'
    AND NEW.latitude BETWEEN -90 AND 90 AND NEW.longitude BETWEEN -180 AND 180
    AND NEW.accuracy_m IS NULL)
  OR (NEW.location_state = 'verified'
    AND NEW.latitude BETWEEN -90 AND 90 AND NEW.longitude BETWEEN -180 AND 180
    AND NEW.accuracy_m > 0)
)
BEGIN SELECT RAISE(ABORT, 'a Dwelling location must match its state'); END;

-- A Data Quality Review item (GLOSSARY): a record that contradicts itself, kept for
-- a person to examine. Nothing is corrected and no value is chosen as true by
-- raising one. The first item type is the village that does not match the Dwelling's
-- location against the configured subdistrict boundaries (#17); its evidence is the
-- address version it was raised on and the subdistrict the location fell in, if any.
-- Deciding items arrives with the District Health Office's queues (#55).
CREATE TABLE registry_data_quality_review_item (
  item_id TEXT PRIMARY KEY,
  item_type TEXT NOT NULL CHECK (item_type IN ('village_location_mismatch')),
  item_type_version INTEGER NOT NULL CHECK (item_type_version >= 1),
  subject_kind TEXT NOT NULL CHECK (subject_kind IN ('dwelling')),
  subject_id TEXT NOT NULL,
  evidence TEXT NOT NULL CHECK (json_valid(evidence)),
  origin TEXT NOT NULL,
  opened_at TEXT NOT NULL,
  opened_by TEXT NOT NULL
);

CREATE INDEX registry_data_quality_review_item_subject
  ON registry_data_quality_review_item (subject_kind, subject_id);

-- Append-only: an item is never edited or removed; its decision is recorded apart (#55).
CREATE TRIGGER registry_data_quality_review_item_no_update
BEFORE UPDATE ON registry_data_quality_review_item
BEGIN SELECT RAISE(ABORT, 'registry data quality review items are append-only'); END;
CREATE TRIGGER registry_data_quality_review_item_no_delete
BEFORE DELETE ON registry_data_quality_review_item
BEGIN SELECT RAISE(ABORT, 'registry data quality review items are append-only'); END;
