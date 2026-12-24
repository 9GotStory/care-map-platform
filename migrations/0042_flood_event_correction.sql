-- Owner: Flood (ADR-0014, ADR-0023; #33). Corrections of an open Flood Event's name and start,
-- each kept with what stood before it. No Person is named. Synthetic Data only (ADR-0018).
--
-- Expand only (ADR-0028).

-- version counts an event's corrections, so two made on the same one cannot both stand.
CREATE TABLE flood_event_correction (
  event_id TEXT NOT NULL REFERENCES flood_event (event_id),
  version INTEGER NOT NULL CHECK (version >= 1),
  name_before TEXT NOT NULL,
  name TEXT NOT NULL,
  started_at_before TEXT NOT NULL,
  started_at TEXT NOT NULL,
  reason TEXT NOT NULL CHECK (length(trim(reason)) > 0),
  changed_at TEXT NOT NULL,
  changed_by TEXT NOT NULL,
  PRIMARY KEY (event_id, version),
  CHECK (name <> name_before OR started_at <> started_at_before)
);

-- The history is only added to, and only while the event is open.
CREATE TRIGGER flood_event_correction_no_update BEFORE UPDATE ON flood_event_correction
BEGIN SELECT RAISE(ABORT, 'a Flood Event correction is append-only'); END;
CREATE TRIGGER flood_event_correction_no_delete BEFORE DELETE ON flood_event_correction
BEGIN SELECT RAISE(ABORT, 'a Flood Event correction is append-only'); END;
CREATE TRIGGER flood_event_correction_open_only BEFORE INSERT ON flood_event_correction
WHEN (SELECT closed_at FROM flood_event WHERE event_id = NEW.event_id) IS NOT NULL
BEGIN SELECT RAISE(ABORT, 'a closed Flood Event is read-only'); END;

-- No status takes effect before its event began, whichever of the two is saved last.
CREATE TRIGGER flood_event_starts_before_its_statuses BEFORE UPDATE OF started_at ON flood_event
WHEN EXISTS (
  SELECT 1 FROM flood_evacuation_status
   WHERE event_id = NEW.event_id AND effective_at < NEW.started_at
)
BEGIN SELECT RAISE(ABORT, 'a Flood Event starts before its statuses'); END;
CREATE TRIGGER flood_evacuation_status_after_the_start BEFORE INSERT ON flood_evacuation_status
WHEN NEW.effective_at < (SELECT started_at FROM flood_event WHERE event_id = NEW.event_id)
BEGIN SELECT RAISE(ABORT, 'a status takes effect after its Flood Event began'); END;
