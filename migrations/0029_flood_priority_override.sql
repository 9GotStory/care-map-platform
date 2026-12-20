-- Owner: Flood (ADR-0014, ADR-0023; #31). Priority Overrides within a Flood Event: an
-- authorised person's replacement of a calculated Evacuation Priority, and its withdrawal.
-- The calculated value is never stored here or anywhere: it is worked out as it is read.
-- Synthetic Data only (ADR-0018).
--
-- Expand only (ADR-0028). Persons and Service Units are named by their IDs, held without a key
-- to the registry's tables.

-- One row for each override or withdrawal of one Person's priority in one event. version counts
-- a Person's rows in the order they were entered, so two made on the same version cannot both
-- stand; the latest says whether an override is in force.
CREATE TABLE flood_priority_override (
  event_id TEXT NOT NULL REFERENCES flood_event (event_id),
  person_id TEXT NOT NULL,
  version INTEGER NOT NULL CHECK (version >= 1),
  kind TEXT NOT NULL CHECK (kind IN ('override', 'withdrawal')),
  -- The level an override gives; a withdrawal gives none.
  level TEXT CHECK (level IN ('high', 'mid', 'low')),
  reason TEXT NOT NULL CHECK (length(trim(reason)) > 0),
  entered_at TEXT NOT NULL,
  entered_by TEXT NOT NULL,
  -- The Service Unit it was made for; none when the District Health Office made it.
  service_unit_id TEXT,
  PRIMARY KEY (event_id, person_id, version),
  CHECK ((level IS NOT NULL) = (kind = 'override'))
);

-- The history is only added to, and only while the event is open.
CREATE TRIGGER flood_priority_override_no_update BEFORE UPDATE ON flood_priority_override
BEGIN SELECT RAISE(ABORT, 'the Priority Override history is append-only'); END;
CREATE TRIGGER flood_priority_override_no_delete BEFORE DELETE ON flood_priority_override
BEGIN SELECT RAISE(ABORT, 'the Priority Override history is append-only'); END;
CREATE TRIGGER flood_priority_override_open_only BEFORE INSERT ON flood_priority_override
WHEN (SELECT closed_at FROM flood_event WHERE event_id = NEW.event_id) IS NOT NULL
BEGIN SELECT RAISE(ABORT, 'a closed Flood Event is read-only'); END;
