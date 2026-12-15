-- Owner: Flood (ADR-0014, ADR-0023; #28). An enrollment tied to a Flood Event is an
-- Emergency Enrollment in it (GLOSSARY; Spec #2); one without an event is ordinary.
-- Synthetic Data only (ADR-0018).
--
-- Expand only (ADR-0028): every enrollment written before this stays valid as an ordinary one.
-- What writes an Emergency Enrollment comes with #34.
ALTER TABLE flood_enrollment ADD COLUMN event_id TEXT REFERENCES flood_event (event_id);
CREATE INDEX flood_enrollment_by_event ON flood_enrollment (event_id) WHERE event_id IS NOT NULL;
