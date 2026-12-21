-- Owner: Platform Layer (ADR-0014, ADR-0009; #115). Bounded grants: what one user may do beyond
-- their roles, within one event of one Module, in named villages, for named fields and actions,
-- for a time. Every bound is required. Synthetic Data only (ADR-0018).
--
-- Expand only (ADR-0028). The event is the owning Module's, named by an opaque reference, and
-- the villages by their codes, both held without a key to another owner's tables.
CREATE TABLE platform_bounded_grant (
  grant_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES platform_user_account (user_id),
  module_id TEXT NOT NULL CHECK (length(trim(module_id)) > 0),
  event_reference TEXT NOT NULL CHECK (length(trim(event_reference)) > 0),
  village_codes TEXT NOT NULL CHECK (json_valid(village_codes) AND json_array_length(village_codes) > 0),
  fields TEXT NOT NULL CHECK (json_valid(fields) AND json_array_length(fields) > 0),
  actions TEXT NOT NULL CHECK (json_valid(actions) AND json_array_length(actions) > 0),
  reason TEXT NOT NULL CHECK (length(trim(reason)) > 0),
  starts_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  given_at TEXT NOT NULL,
  given_by TEXT NOT NULL,
  CHECK (starts_at < expires_at)
);
CREATE INDEX platform_bounded_grant_by_user ON platform_bounded_grant (user_id, module_id);

-- A grant is never widened, prolonged or removed: it is kept for the review after the event.
CREATE TRIGGER platform_bounded_grant_no_update BEFORE UPDATE ON platform_bounded_grant
BEGIN SELECT RAISE(ABORT, 'a bounded grant is never rewritten'); END;
CREATE TRIGGER platform_bounded_grant_no_delete BEFORE DELETE ON platform_bounded_grant
BEGIN SELECT RAISE(ABORT, 'a bounded grant is never removed'); END;

-- The events their Modules closed: a grant for one of them ends then, whatever its expiry.
CREATE TABLE platform_bounded_grant_event_end (
  module_id TEXT NOT NULL CHECK (length(trim(module_id)) > 0),
  event_reference TEXT NOT NULL CHECK (length(trim(event_reference)) > 0),
  ended_at TEXT NOT NULL,
  ended_by TEXT NOT NULL,
  PRIMARY KEY (module_id, event_reference)
);
CREATE TRIGGER platform_bounded_grant_event_end_no_update BEFORE UPDATE ON platform_bounded_grant_event_end
BEGIN SELECT RAISE(ABORT, 'an event whose grants ended stays ended'); END;
CREATE TRIGGER platform_bounded_grant_event_end_no_delete BEFORE DELETE ON platform_bounded_grant_event_end
BEGIN SELECT RAISE(ABORT, 'an event whose grants ended stays ended'); END;

-- Checked as a grant is written, so one given while its event closes is refused or ends with it.
CREATE TRIGGER platform_bounded_grant_open_event_only BEFORE INSERT ON platform_bounded_grant
WHEN EXISTS (SELECT 1 FROM platform_bounded_grant_event_end
              WHERE module_id = NEW.module_id AND event_reference = NEW.event_reference)
BEGIN SELECT RAISE(ABORT, 'the grants of this event have ended'); END;
