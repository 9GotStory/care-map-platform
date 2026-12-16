-- Owner: Vulnerable Person Registry (ADR-0008; #21). Recording and correcting a death: which
-- operation changed a Vital Status, and why. Synthetic Data only until the Real-Data Gate
-- (ADR-0018, ADR-0034).
--
-- Expand only (ADR-0028): nullable columns, so every version written before this migration
-- stays valid.

ALTER TABLE registry_vital_status_version ADD COLUMN operation TEXT
  CHECK (operation IN ('death_report', 'death_confirmation', 'death_correction'));
-- A correction states its reason in words; a report or confirmation is explained by its source.
ALTER TABLE registry_vital_status_version ADD COLUMN reason TEXT
  CHECK (reason IS NULL OR length(trim(reason)) > 0);

-- A Primary Residence that ended with no other one beginning. A Relocation still ends a
-- Residence by its next version alone.
CREATE TABLE registry_residence_end (
  person_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  effective_from TEXT NOT NULL,
  recorded_at TEXT NOT NULL,
  recorded_by TEXT NOT NULL,
  ended_by_death INTEGER,
  PRIMARY KEY (person_id, version),
  FOREIGN KEY (person_id, version) REFERENCES registry_residence_version (person_id, version)
);

CREATE TRIGGER registry_residence_end_no_update BEFORE UPDATE ON registry_residence_end
BEGIN SELECT RAISE(ABORT, 'registry person data is append-only'); END;
CREATE TRIGGER registry_residence_end_no_delete BEFORE DELETE ON registry_residence_end
BEGIN SELECT RAISE(ABORT, 'registry person data is append-only'); END;

-- `ended_by_death` on an ending: the version of the Vital Status that confirmed the death it
-- came from, so that correcting the death can say what it ended, and nothing else.
ALTER TABLE registry_vulnerability_membership_version ADD COLUMN ended_by_death INTEGER;
ALTER TABLE registry_care_responsibility_version ADD COLUMN ended_by_death INTEGER;
ALTER TABLE registry_supporting_care_unit_end ADD COLUMN ended_by_death INTEGER;

-- Held by the database (BEH-014, BEH-015): nothing a death ends begins for a Person who is
-- Deceased, however close together the two are saved.
CREATE TRIGGER registry_residence_not_after_death BEFORE INSERT ON registry_residence_version
WHEN (SELECT status FROM registry_vital_status_version WHERE person_id = NEW.person_id
       ORDER BY version DESC LIMIT 1) = 'deceased'
BEGIN SELECT RAISE(ABORT, 'nothing begins for a deceased person'); END;
CREATE TRIGGER registry_membership_not_after_death
BEFORE INSERT ON registry_vulnerability_membership_version
WHEN NEW.state = 'member'
 AND (SELECT status FROM registry_vital_status_version WHERE person_id = NEW.person_id
       ORDER BY version DESC LIMIT 1) = 'deceased'
BEGIN SELECT RAISE(ABORT, 'nothing begins for a deceased person'); END;
CREATE TRIGGER registry_care_responsibility_not_after_death
BEFORE INSERT ON registry_care_responsibility_version
WHEN NEW.primary_service_unit_id IS NOT NULL
 AND (SELECT status FROM registry_vital_status_version WHERE person_id = NEW.person_id
       ORDER BY version DESC LIMIT 1) = 'deceased'
BEGIN SELECT RAISE(ABORT, 'nothing begins for a deceased person'); END;
CREATE TRIGGER registry_supporting_care_unit_not_after_death
BEFORE INSERT ON registry_supporting_care_unit
WHEN (SELECT status FROM registry_vital_status_version WHERE person_id = NEW.person_id
       ORDER BY version DESC LIMIT 1) = 'deceased'
BEGIN SELECT RAISE(ABORT, 'nothing begins for a deceased person'); END;
