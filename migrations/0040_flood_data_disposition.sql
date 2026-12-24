-- Owner: Flood (ADR-0011, ADR-0014; #38). What Flood holds about a Person can be deleted by their
-- Data Disposition, and by nothing else. Synthetic Data only (ADR-0018).
--
-- Expand only (ADR-0028): no row written before this migration changes, and every deletion the
-- triggers below refused is still refused.

-- Whose data Flood is disposing of. The row is written and removed in the one transaction that
-- deletes their rows, so none is ever left to be read.
CREATE TABLE flood_person_disposition (
  person_id TEXT NOT NULL PRIMARY KEY
);

DROP TRIGGER flood_evacuation_status_no_delete;
CREATE TRIGGER flood_evacuation_status_no_delete BEFORE DELETE ON flood_evacuation_status
WHEN NOT EXISTS (SELECT 1 FROM flood_person_disposition WHERE person_id = OLD.person_id)
BEGIN SELECT RAISE(ABORT, 'the Evacuation Status history is append-only'); END;

DROP TRIGGER flood_priority_override_no_delete;
CREATE TRIGGER flood_priority_override_no_delete BEFORE DELETE ON flood_priority_override
WHEN NOT EXISTS (SELECT 1 FROM flood_person_disposition WHERE person_id = OLD.person_id)
BEGIN SELECT RAISE(ABORT, 'the Priority Override history is append-only'); END;
