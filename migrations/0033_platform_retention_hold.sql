-- Owner: Platform Layer (ADR-0011, ADR-0014; #25). Retention Holds: a pause on Data Disposition
-- for stated records, which also keeps their Module from being Retired (BEH-010). Managing them
-- is outside V1 (Spec #1), so nothing writes here yet but fixtures. Synthetic Data only (ADR-0018).
--
-- Expand only (ADR-0028). The Module and the Person are named by reference, held without a key
-- to another owner's tables. One hold covers one Module's records: about the Person it names,
-- or all of them when it names none. A review date is required, for no hold runs without one.
CREATE TABLE platform_retention_hold (
  hold_id TEXT PRIMARY KEY,
  module_id TEXT NOT NULL CHECK (length(trim(module_id)) > 0),
  person_id TEXT,
  reason TEXT NOT NULL CHECK (length(trim(reason)) > 0),
  approved_by TEXT NOT NULL,
  starts_on TEXT NOT NULL,
  review_on TEXT NOT NULL,
  CHECK (starts_on <= review_on)
);
CREATE INDEX platform_retention_hold_by_module ON platform_retention_hold (module_id, person_id);

-- A hold stays in force past its review date until a person ends it, with a reason.
CREATE TABLE platform_retention_hold_end (
  hold_id TEXT PRIMARY KEY REFERENCES platform_retention_hold (hold_id),
  reason TEXT NOT NULL CHECK (length(trim(reason)) > 0),
  ended_by TEXT NOT NULL,
  ended_at TEXT NOT NULL
);

-- A hold is ended, never rewritten or removed.
CREATE TRIGGER platform_retention_hold_no_update BEFORE UPDATE ON platform_retention_hold
BEGIN SELECT RAISE(ABORT, 'a retention hold is never rewritten'); END;
CREATE TRIGGER platform_retention_hold_no_delete BEFORE DELETE ON platform_retention_hold
BEGIN SELECT RAISE(ABORT, 'a retention hold is never removed'); END;
CREATE TRIGGER platform_retention_hold_end_no_update BEFORE UPDATE ON platform_retention_hold_end
BEGIN SELECT RAISE(ABORT, 'the end of a retention hold is never rewritten'); END;
CREATE TRIGGER platform_retention_hold_end_no_delete BEFORE DELETE ON platform_retention_hold_end
BEGIN SELECT RAISE(ABORT, 'the end of a retention hold is never removed'); END;
