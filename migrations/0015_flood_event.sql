-- Owner: Flood (ADR-0014, ADR-0023; #27). Declared Flood Events and their areas.
-- Synthetic Data only (ADR-0018).
--
-- Expand only (ADR-0028). Villages are named by their code, held without a key to the
-- registry's tables.

-- A Flood Event (GLOSSARY): open until it is closed, and never reopened.
CREATE TABLE flood_event (
  event_id TEXT PRIMARY KEY,
  name TEXT NOT NULL CHECK (length(trim(name)) > 0),
  started_at TEXT NOT NULL,
  declared_at TEXT NOT NULL,
  declared_by TEXT NOT NULL,
  closed_at TEXT,
  closed_by TEXT,
  CHECK (started_at <= declared_at),
  CHECK ((closed_at IS NULL) = (closed_by IS NULL))
);

CREATE TRIGGER flood_event_never_reopened BEFORE UPDATE ON flood_event
WHEN OLD.closed_at IS NOT NULL
BEGIN SELECT RAISE(ABORT, 'a closed Flood Event is read-only'); END;
CREATE TRIGGER flood_event_no_delete BEFORE DELETE ON flood_event
BEGIN SELECT RAISE(ABORT, 'a Flood Event is never removed'); END;

-- Each version of an event's area; the current one is the latest. description names the
-- places as they were named when the area was set (Product Owner, #27).
CREATE TABLE flood_event_area_version (
  event_id TEXT NOT NULL REFERENCES flood_event (event_id),
  version INTEGER NOT NULL CHECK (version >= 1),
  description TEXT NOT NULL CHECK (length(trim(description)) > 0),
  -- What the area held as it was set, as counts in JSON: never a Person.
  preview_counts TEXT NOT NULL CHECK (json_valid(preview_counts)),
  changed_at TEXT NOT NULL,
  changed_by TEXT NOT NULL,
  PRIMARY KEY (event_id, version)
);

-- The villages of one version: a subdistrict chosen whole is kept as all its villages.
CREATE TABLE flood_event_area_village (
  event_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  village_code TEXT NOT NULL CHECK (length(village_code) = 8 AND village_code NOT GLOB '*[^0-9]*'),
  PRIMARY KEY (event_id, version, village_code),
  FOREIGN KEY (event_id, version) REFERENCES flood_event_area_version (event_id, version)
);
CREATE INDEX flood_event_area_village_by_village ON flood_event_area_village (village_code);

-- The history is only added to, and only while the event is open.
CREATE TRIGGER flood_event_area_version_no_update BEFORE UPDATE ON flood_event_area_version
BEGIN SELECT RAISE(ABORT, 'a Flood Event area history is append-only'); END;
CREATE TRIGGER flood_event_area_version_no_delete BEFORE DELETE ON flood_event_area_version
BEGIN SELECT RAISE(ABORT, 'a Flood Event area history is append-only'); END;
CREATE TRIGGER flood_event_area_version_open_only BEFORE INSERT ON flood_event_area_version
WHEN (SELECT closed_at FROM flood_event WHERE event_id = NEW.event_id) IS NOT NULL
BEGIN SELECT RAISE(ABORT, 'a closed Flood Event is read-only'); END;
CREATE TRIGGER flood_event_area_village_no_update BEFORE UPDATE ON flood_event_area_village
BEGIN SELECT RAISE(ABORT, 'a Flood Event area history is append-only'); END;
CREATE TRIGGER flood_event_area_village_no_delete BEFORE DELETE ON flood_event_area_village
BEGIN SELECT RAISE(ABORT, 'a Flood Event area history is append-only'); END;
CREATE TRIGGER flood_event_area_village_open_only BEFORE INSERT ON flood_event_area_village
WHEN (SELECT closed_at FROM flood_event WHERE event_id = NEW.event_id) IS NOT NULL
BEGIN SELECT RAISE(ABORT, 'a closed Flood Event is read-only'); END;

-- Two open events never share a village (Spec #2, Domain model). Checked as each village
-- is written, in the same transaction, so two declarations at once cannot both stand.
CREATE TRIGGER flood_event_areas_never_overlap BEFORE INSERT ON flood_event_area_village
WHEN EXISTS (
  SELECT 1 FROM flood_event_area_village v
    JOIN flood_event e ON e.event_id = v.event_id
   WHERE v.village_code = NEW.village_code
     AND v.event_id <> NEW.event_id
     AND e.closed_at IS NULL
     AND v.version = (SELECT MAX(version) FROM flood_event_area_version WHERE event_id = v.event_id)
)
BEGIN SELECT RAISE(ABORT, 'open flood events share a village'); END;

-- A Person under Flood's care (GLOSSARY, Module Enrollment): start, end and reason. The
-- Person is named by Person ID, without a key to the registry's tables. What enrols a
-- Person comes with the Enrollment Criteria (#28, OI-25).
CREATE TABLE flood_enrollment (
  enrollment_id TEXT PRIMARY KEY,
  person_id TEXT NOT NULL,
  reason TEXT NOT NULL CHECK (length(trim(reason)) > 0),
  started_at TEXT NOT NULL,
  started_by TEXT NOT NULL,
  ended_at TEXT,
  ended_by TEXT,
  CHECK ((ended_at IS NULL) = (ended_by IS NULL)),
  CHECK (ended_at IS NULL OR ended_at >= started_at)
);
CREATE UNIQUE INDEX flood_enrollment_one_at_a_time ON flood_enrollment (person_id)
  WHERE ended_at IS NULL;
