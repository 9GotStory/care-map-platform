-- Owner: Flood (ADR-0014, ADR-0023; #34). An Emergency Enrollment stands beside any other
-- enrollment of the Person (Product Owner, 2026-12-17): one ordinary enrollment open at a
-- time, and one Emergency Enrollment open in each event. Synthetic Data only (ADR-0018).
--
-- Expand only (ADR-0028): every row the dropped index allowed is still allowed.
CREATE UNIQUE INDEX flood_enrollment_one_ordinary_at_a_time ON flood_enrollment (person_id)
  WHERE ended_at IS NULL AND event_id IS NULL;
CREATE UNIQUE INDEX flood_enrollment_one_in_each_event ON flood_enrollment (person_id, event_id)
  WHERE ended_at IS NULL AND event_id IS NOT NULL;
-- Who is enrolled now, however they are.
CREATE INDEX flood_enrollment_open_by_person ON flood_enrollment (person_id)
  WHERE ended_at IS NULL;
DROP INDEX flood_enrollment_one_at_a_time;

-- Nobody is added to an event once it is closed, however close together the two are saved. How an
-- enrollment in it ends is not held here.
CREATE TRIGGER flood_enrollment_open_event_only BEFORE INSERT ON flood_enrollment
WHEN (SELECT closed_at FROM flood_event WHERE event_id = NEW.event_id) IS NOT NULL
BEGIN SELECT RAISE(ABORT, 'a closed Flood Event is read-only'); END;
