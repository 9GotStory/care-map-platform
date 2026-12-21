-- Owner: PM2.5 (ADR-0014, ADR-0024; #47). What else a Monitoring Record holds: the advice
-- given and the measures provided, chosen from declared lists, and Warning-sign Screening
-- answers keyed to the approved item version. No diagnosis and no treatment has a column here.
-- Synthetic Data only (ADR-0018).
--
-- Expand only (ADR-0028). The codes are held to the declared lists by the Module, which may
-- extend them, so the database checks only that one is there.

-- The version of the declared lists the record was chosen from; none for an attempt that did
-- not reach the Person, which chose nothing.
ALTER TABLE pm25_monitoring_record ADD COLUMN lists_version TEXT
  CHECK (lists_version IS NULL OR length(trim(lists_version)) > 0);

CREATE TABLE pm25_monitoring_advice (
  record_id TEXT NOT NULL REFERENCES pm25_monitoring_record (record_id),
  code TEXT NOT NULL CHECK (length(trim(code)) > 0),
  -- The order it was given in.
  position INTEGER NOT NULL CHECK (position >= 0),
  PRIMARY KEY (record_id, code)
);

CREATE TABLE pm25_monitoring_measure (
  record_id TEXT NOT NULL REFERENCES pm25_monitoring_record (record_id),
  code TEXT NOT NULL CHECK (length(trim(code)) > 0),
  position INTEGER NOT NULL CHECK (position >= 0),
  PRIMARY KEY (record_id, code)
);

-- Each item of the screening version in force, answered yes or no.
CREATE TABLE pm25_screening_answer (
  record_id TEXT NOT NULL REFERENCES pm25_monitoring_record (record_id),
  screening_version TEXT NOT NULL CHECK (length(trim(screening_version)) > 0),
  item TEXT NOT NULL CHECK (length(trim(item)) > 0),
  answer TEXT NOT NULL CHECK (answer IN ('yes', 'no')),
  position INTEGER NOT NULL CHECK (position >= 0),
  PRIMARY KEY (record_id, item)
);

-- A record is never rewritten, and nothing is added to it once it is made: what it holds is
-- written with it, within an open episode. Only Data Disposition (#52) will remove one.
CREATE TRIGGER pm25_monitoring_advice_no_update BEFORE UPDATE ON pm25_monitoring_advice
BEGIN SELECT RAISE(ABORT, 'a Monitoring Record is never rewritten'); END;
CREATE TRIGGER pm25_monitoring_measure_no_update BEFORE UPDATE ON pm25_monitoring_measure
BEGIN SELECT RAISE(ABORT, 'a Monitoring Record is never rewritten'); END;
CREATE TRIGGER pm25_screening_answer_no_update BEFORE UPDATE ON pm25_screening_answer
BEGIN SELECT RAISE(ABORT, 'a Monitoring Record is never rewritten'); END;
CREATE TRIGGER pm25_monitoring_advice_open_only BEFORE INSERT ON pm25_monitoring_advice
WHEN (SELECT e.status FROM pm25_monitoring_record m JOIN pm25_episode e USING (episode_id)
       WHERE m.record_id = NEW.record_id) IS NOT 'confirmed'
BEGIN SELECT RAISE(ABORT, 'a follow-up is recorded only within an open PM2.5 Episode'); END;
CREATE TRIGGER pm25_monitoring_measure_open_only BEFORE INSERT ON pm25_monitoring_measure
WHEN (SELECT e.status FROM pm25_monitoring_record m JOIN pm25_episode e USING (episode_id)
       WHERE m.record_id = NEW.record_id) IS NOT 'confirmed'
BEGIN SELECT RAISE(ABORT, 'a follow-up is recorded only within an open PM2.5 Episode'); END;
CREATE TRIGGER pm25_screening_answer_open_only BEFORE INSERT ON pm25_screening_answer
WHEN (SELECT e.status FROM pm25_monitoring_record m JOIN pm25_episode e USING (episode_id)
       WHERE m.record_id = NEW.record_id) IS NOT 'confirmed'
BEGIN SELECT RAISE(ABORT, 'a follow-up is recorded only within an open PM2.5 Episode'); END;

-- What became of a referral, from the declared list of outcomes, and the version of that list.
-- A row written before this migration has neither; from here on the Module always writes both.
ALTER TABLE pm25_referral_outcome ADD COLUMN outcome TEXT
  CHECK (outcome IS NULL OR length(trim(outcome)) > 0);
ALTER TABLE pm25_referral_outcome ADD COLUMN lists_version TEXT
  CHECK (lists_version IS NULL OR length(trim(lists_version)) > 0);

-- A correction (Spec #3 story 52): the record that puts another right, holding every value as
-- it should have been, and why. The record it corrects is kept as it was, and no longer
-- stands; each record is corrected at most once, so a later correction corrects the
-- correction. original_record_id names the first of the line, which a referral's outcome and
-- the record's first recorder belong to. A correction is made within the open episode, as its
-- record is; one after closing comes with #51.
CREATE TABLE pm25_monitoring_correction (
  record_id TEXT PRIMARY KEY REFERENCES pm25_monitoring_record (record_id),
  corrects_record_id TEXT NOT NULL UNIQUE REFERENCES pm25_monitoring_record (record_id),
  original_record_id TEXT NOT NULL REFERENCES pm25_monitoring_record (record_id),
  reason TEXT NOT NULL CHECK (length(trim(reason)) > 0),
  CHECK (record_id <> corrects_record_id)
);
CREATE INDEX pm25_monitoring_correction_by_original ON pm25_monitoring_correction (original_record_id);
CREATE TRIGGER pm25_monitoring_correction_no_update BEFORE UPDATE ON pm25_monitoring_correction
BEGIN SELECT RAISE(ABORT, 'a Monitoring Record is never rewritten'); END;
