-- Owner: PM2.5 (ADR-0014, ADR-0025; #43). PM2.5 Episodes as the system proposes them and
-- an Event Coordinator decides them. Environmental data and staff references only: no
-- Person is named. Synthetic Data only (ADR-0018).
--
-- Expand only (ADR-0028). Subdistricts are named by their code, held without a key to the
-- registry's tables.

-- A PM2.5 Episode (GLOSSARY): proposed, then confirmed or dismissed; a confirmed one is
-- closed in the end. version counts its changes of state, one for each.
CREATE TABLE pm25_episode (
  episode_id TEXT PRIMARY KEY,
  status TEXT NOT NULL CHECK (status IN ('proposed', 'confirmed', 'dismissed', 'closed')),
  version INTEGER NOT NULL CHECK (version >= 1),
  -- The version of the episode rules it was proposed under.
  rules_version TEXT NOT NULL,
  proposed_at TEXT NOT NULL,
  -- Given at confirmation: a proposal has no name of its own.
  name TEXT CHECK (length(trim(name)) > 0),
  decided_at TEXT,
  decided_by TEXT,
  dismissal_reason TEXT CHECK (length(trim(dismissal_reason)) > 0),
  closed_at TEXT,
  closed_by TEXT,
  CHECK ((status = 'proposed') = (decided_at IS NULL)),
  CHECK ((decided_at IS NULL) = (decided_by IS NULL)),
  CHECK ((status IN ('confirmed', 'closed')) = (name IS NOT NULL)),
  CHECK ((status = 'dismissed') = (dismissal_reason IS NOT NULL)),
  CHECK ((status = 'closed') = (closed_at IS NOT NULL)),
  CHECK ((closed_at IS NULL) = (closed_by IS NULL))
);

-- At most one episode is proposed or confirmed at a time, whatever two retrievals do at once.
CREATE UNIQUE INDEX pm25_episode_one_at_a_time ON pm25_episode ((1))
  WHERE status IN ('proposed', 'confirmed');

-- One proposal has one decision: a change is made to the version it was decided on, so the
-- second of two at once is refused whole. A dismissed or closed episode never moves again.
CREATE TRIGGER pm25_episode_moves_forward BEFORE UPDATE ON pm25_episode
WHEN NEW.version <> OLD.version + 1
  OR OLD.status IN ('dismissed', 'closed')
  OR (OLD.status = 'proposed' AND NEW.status NOT IN ('confirmed', 'dismissed'))
  OR (OLD.status = 'confirmed' AND NEW.status NOT IN ('confirmed', 'closed'))
BEGIN SELECT RAISE(ABORT, 'the PM2.5 Episode was already decided'); END;
CREATE TRIGGER pm25_episode_no_delete BEFORE DELETE ON pm25_episode
BEGIN SELECT RAISE(ABORT, 'a PM2.5 Episode is never removed'); END;

-- The readings that led to the proposal, by reference. Their subdistricts are the proposed area.
CREATE TABLE pm25_episode_trigger_reading (
  episode_id TEXT NOT NULL REFERENCES pm25_episode (episode_id),
  source_id TEXT NOT NULL,
  subdistrict_code TEXT NOT NULL,
  averaging_period TEXT NOT NULL,
  data_time TEXT NOT NULL,
  PRIMARY KEY (episode_id, source_id, subdistrict_code, averaging_period, data_time),
  FOREIGN KEY (source_id, subdistrict_code, averaging_period, data_time)
    REFERENCES pm25_air_quality_reading (source_id, subdistrict_code, averaging_period, data_time)
);
CREATE TRIGGER pm25_episode_trigger_reading_no_update BEFORE UPDATE ON pm25_episode_trigger_reading
BEGIN SELECT RAISE(ABORT, 'what a PM2.5 Episode was proposed on is never changed'); END;
CREATE TRIGGER pm25_episode_trigger_reading_no_delete BEFORE DELETE ON pm25_episode_trigger_reading
BEGIN SELECT RAISE(ABORT, 'what a PM2.5 Episode was proposed on is never changed'); END;

-- Each version of a confirmed episode's area; the current one is the latest, and the first is
-- the set chosen at confirmation. description names the places as they were named then.
CREATE TABLE pm25_episode_area_version (
  episode_id TEXT NOT NULL REFERENCES pm25_episode (episode_id),
  version INTEGER NOT NULL CHECK (version >= 1),
  description TEXT NOT NULL CHECK (length(trim(description)) > 0),
  changed_at TEXT NOT NULL,
  changed_by TEXT NOT NULL,
  PRIMARY KEY (episode_id, version)
);
CREATE TABLE pm25_episode_area_subdistrict (
  episode_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  subdistrict_code TEXT NOT NULL CHECK (length(subdistrict_code) = 6 AND subdistrict_code NOT GLOB '*[^0-9]*'),
  PRIMARY KEY (episode_id, version, subdistrict_code),
  FOREIGN KEY (episode_id, version) REFERENCES pm25_episode_area_version (episode_id, version)
);

-- The history is only added to, and only while the episode is confirmed and open.
CREATE TRIGGER pm25_episode_area_version_no_update BEFORE UPDATE ON pm25_episode_area_version
BEGIN SELECT RAISE(ABORT, 'a PM2.5 Episode area history is append-only'); END;
CREATE TRIGGER pm25_episode_area_version_no_delete BEFORE DELETE ON pm25_episode_area_version
BEGIN SELECT RAISE(ABORT, 'a PM2.5 Episode area history is append-only'); END;
CREATE TRIGGER pm25_episode_area_version_confirmed_only BEFORE INSERT ON pm25_episode_area_version
WHEN (SELECT status FROM pm25_episode WHERE episode_id = NEW.episode_id) <> 'confirmed'
BEGIN SELECT RAISE(ABORT, 'only a confirmed PM2.5 Episode has an area'); END;
CREATE TRIGGER pm25_episode_area_subdistrict_no_update BEFORE UPDATE ON pm25_episode_area_subdistrict
BEGIN SELECT RAISE(ABORT, 'a PM2.5 Episode area history is append-only'); END;
CREATE TRIGGER pm25_episode_area_subdistrict_no_delete BEFORE DELETE ON pm25_episode_area_subdistrict
BEGIN SELECT RAISE(ABORT, 'a PM2.5 Episode area history is append-only'); END;
CREATE TRIGGER pm25_episode_area_subdistrict_confirmed_only BEFORE INSERT ON pm25_episode_area_subdistrict
WHEN (SELECT status FROM pm25_episode WHERE episode_id = NEW.episode_id) <> 'confirmed'
BEGIN SELECT RAISE(ABORT, 'only a confirmed PM2.5 Episode has an area'); END;
