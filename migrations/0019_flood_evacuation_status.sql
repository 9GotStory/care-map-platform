-- Owner: Flood (ADR-0014, ADR-0023; #29). Evacuation Status within a Flood Event, and the
-- Evacuation Locations people are taken to. Synthetic Data only (ADR-0018).
--
-- Expand only (ADR-0028). Persons, villages and Service Units are named by their IDs, held
-- without a key to the registry's tables.

-- A named place in the Geographic Scope (GLOSSARY: Evacuation Location). No row comes with
-- this migration: synthetic ones are seeded locally until #40 manages them.
CREATE TABLE flood_evacuation_location (
  location_id TEXT PRIMARY KEY,
  name TEXT NOT NULL CHECK (length(trim(name)) > 0),
  village_code TEXT NOT NULL CHECK (length(village_code) = 8 AND village_code NOT GLOB '*[^0-9]*')
);

-- What was recorded of one Person's evacuation in one event, one row for each time. No row
-- means not yet contacted. version counts a Person's records in the order they were entered,
-- so two made on the same version cannot both stand; which is current goes by effective_at.
CREATE TABLE flood_evacuation_status (
  event_id TEXT NOT NULL REFERENCES flood_event (event_id),
  person_id TEXT NOT NULL,
  version INTEGER NOT NULL CHECK (version >= 1),
  status TEXT NOT NULL CHECK (status IN
    ('not_contacted', 'awaiting', 'evacuated', 'staying_in_place', 'unreachable')),
  -- Evacuated: to a recorded Evacuation Location, or elsewhere with a note, which makes none.
  evacuation_location_id TEXT REFERENCES flood_evacuation_location (location_id),
  elsewhere_note TEXT CHECK (length(trim(elsewhere_note)) > 0),
  staying_reason TEXT CHECK (staying_reason IN ('refused_to_move', 'judged_safe')),
  unreachable_note TEXT CHECK (length(trim(unreachable_note)) > 0),
  effective_at TEXT NOT NULL,
  entered_at TEXT NOT NULL,
  entered_by TEXT NOT NULL,
  -- The Service Unit it was recorded for; none when the District Health Office recorded it.
  service_unit_id TEXT,
  PRIMARY KEY (event_id, person_id, version),
  CHECK (effective_at <= entered_at),
  CHECK ((evacuation_location_id IS NOT NULL) + (elsewhere_note IS NOT NULL) = (status = 'evacuated')),
  CHECK ((staying_reason IS NOT NULL) = (status = 'staying_in_place')),
  CHECK (unreachable_note IS NULL OR status = 'unreachable')
);

-- The history is only added to, and only while the event is open.
CREATE TRIGGER flood_evacuation_status_no_update BEFORE UPDATE ON flood_evacuation_status
BEGIN SELECT RAISE(ABORT, 'the Evacuation Status history is append-only'); END;
CREATE TRIGGER flood_evacuation_status_no_delete BEFORE DELETE ON flood_evacuation_status
BEGIN SELECT RAISE(ABORT, 'the Evacuation Status history is append-only'); END;
CREATE TRIGGER flood_evacuation_status_open_only BEFORE INSERT ON flood_evacuation_status
WHEN (SELECT closed_at FROM flood_event WHERE event_id = NEW.event_id) IS NOT NULL
BEGIN SELECT RAISE(ABORT, 'a closed Flood Event is read-only'); END;
