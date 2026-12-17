-- Owner: PM2.5 (ADR-0014, ADR-0024; #45). Monitoring Records: what the follow-up state of a
-- Person under Individual Monitoring is worked out from. Nothing writes one until #47, which
-- adds what else a record holds (advice, measures, Warning-sign Screening, corrections).
-- Synthetic Data only (ADR-0018).
--
-- Expand only (ADR-0028). Persons and Service Units are named by their IDs, held without a
-- key to the registry's tables. No diagnosis and no treatment has a column here.

-- One attempt to follow a Person up within an episode; one that did not reach them counts too.
CREATE TABLE pm25_monitoring_record (
  record_id TEXT PRIMARY KEY,
  episode_id TEXT NOT NULL REFERENCES pm25_episode (episode_id),
  person_id TEXT NOT NULL,
  channel TEXT NOT NULL CHECK (channel IN ('phone', 'home_visit')),
  result TEXT NOT NULL CHECK (result IN ('reached', 'unreachable')),
  effective_at TEXT NOT NULL,
  entered_at TEXT NOT NULL,
  entered_by TEXT NOT NULL,
  -- The Service Unit it was recorded for; none when the District Health Office recorded it.
  service_unit_id TEXT,
  CHECK (effective_at <= entered_at)
);
CREATE INDEX pm25_monitoring_record_by_episode ON pm25_monitoring_record (episode_id, person_id);

-- Where a follow-up referred the Person: a Service Unit or hospital of master data, or
-- another place in words.
CREATE TABLE pm25_referral (
  record_id TEXT PRIMARY KEY REFERENCES pm25_monitoring_record (record_id),
  destination_service_unit_id TEXT,
  destination_other TEXT CHECK (length(trim(destination_other)) > 0),
  CHECK ((destination_service_unit_id IS NULL) <> (destination_other IS NULL))
);

-- That what became of a referral is known: pending until it has a row here, which may come
-- after the episode closed. What the outcome was comes with #47, once the outcomes there can
-- be are declared (Spec #3, still open), so that the database can hold them to that list.
CREATE TABLE pm25_referral_outcome (
  record_id TEXT PRIMARY KEY REFERENCES pm25_referral (record_id),
  effective_at TEXT NOT NULL,
  entered_at TEXT NOT NULL,
  entered_by TEXT NOT NULL,
  service_unit_id TEXT,
  CHECK (effective_at <= entered_at)
);

-- A record is never rewritten. Only Data Disposition (#52) will remove one.
CREATE TRIGGER pm25_monitoring_record_no_update BEFORE UPDATE ON pm25_monitoring_record
BEGIN SELECT RAISE(ABORT, 'a Monitoring Record is never rewritten'); END;
CREATE TRIGGER pm25_referral_no_update BEFORE UPDATE ON pm25_referral
BEGIN SELECT RAISE(ABORT, 'a Monitoring Record is never rewritten'); END;
CREATE TRIGGER pm25_referral_outcome_no_update BEFORE UPDATE ON pm25_referral_outcome
BEGIN SELECT RAISE(ABORT, 'a Monitoring Record is never rewritten'); END;

-- Recorded only within an episode that is confirmed and open.
CREATE TRIGGER pm25_monitoring_record_open_only BEFORE INSERT ON pm25_monitoring_record
WHEN (SELECT status FROM pm25_episode WHERE episode_id = NEW.episode_id) IS NOT 'confirmed'
BEGIN SELECT RAISE(ABORT, 'a follow-up is recorded only within an open PM2.5 Episode'); END;
