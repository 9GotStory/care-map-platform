-- Owner: PM2.5 (ADR-0014, ADR-0024; #49). Protection Actions: what was done for the public in
-- a subdistrict during an episode, and how much, in its type's unit. There is no Person column
-- at all (BEH-043): protecting the public never grows the registry. Synthetic Data only
-- (ADR-0018).
--
-- Expand only (ADR-0028). The subdistrict and the Service Unit are named by their codes, held
-- without a key to the registry's tables. The type is held to the declared list by the Module,
-- which the Product Owner may extend, so the database checks only that one is there.
CREATE TABLE pm25_protection_action (
  action_id TEXT PRIMARY KEY,
  episode_id TEXT NOT NULL REFERENCES pm25_episode (episode_id),
  subdistrict_code TEXT NOT NULL CHECK (length(subdistrict_code) = 6),
  type TEXT NOT NULL CHECK (length(trim(type)) > 0),
  -- The version of the declared list the type was chosen from, which says its unit.
  types_version TEXT NOT NULL CHECK (length(trim(types_version)) > 0),
  quantity INTEGER NOT NULL CHECK (quantity >= 1),
  effective_at TEXT NOT NULL,
  entered_at TEXT NOT NULL,
  entered_by TEXT NOT NULL,
  -- The Service Unit it was recorded for; none when the District Health Office recorded it.
  service_unit_id TEXT,
  CHECK (effective_at <= entered_at)
);
CREATE INDEX pm25_protection_action_by_episode ON pm25_protection_action (episode_id);

-- A Protection Action is never rewritten.
CREATE TRIGGER pm25_protection_action_no_update BEFORE UPDATE ON pm25_protection_action
BEGIN SELECT RAISE(ABORT, 'a Protection Action is never rewritten'); END;

-- Recorded only within an episode that is confirmed and open.
CREATE TRIGGER pm25_protection_action_open_only BEFORE INSERT ON pm25_protection_action
WHEN (SELECT status FROM pm25_episode WHERE episode_id = NEW.episode_id) IS NOT 'confirmed'
BEGIN SELECT RAISE(ABORT, 'a Protection Action is recorded only within an open PM2.5 Episode'); END;
