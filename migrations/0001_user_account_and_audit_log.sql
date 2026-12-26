-- A User Account, entered ahead of time and never removed: closing it is a status.
CREATE TABLE user_account (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  -- The address the person signs in with, whatever its letters' case.
  email TEXT NOT NULL COLLATE NOCASE UNIQUE,
  name TEXT NOT NULL,
  -- NULL for an account that is only a System Administrator. The values are the Worker's to check:
  -- Service Unit Staff arrive later, and SQLite cannot widen a CHECK without rebuilding the table.
  role TEXT,
  is_system_administrator INTEGER NOT NULL DEFAULT 0 CHECK (is_system_administrator IN (0, 1)),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
  CHECK (role IS NOT NULL OR is_system_administrator = 1)
);

-- One entry for one action (ADR-0049). It names an account by its id, and holds no e-mail address,
-- no national ID and no other value about a person.
CREATE TABLE audit_log (
  -- Above 0: in a BEFORE INSERT trigger, an id that is not chosen yet reads as -1.
  id INTEGER PRIMARY KEY AUTOINCREMENT CHECK (id > 0),
  occurred_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  user_account_id INTEGER NOT NULL REFERENCES user_account (id),
  action TEXT NOT NULL,
  outcome TEXT NOT NULL CHECK (outcome IN ('allowed', 'refused'))
);

-- An entry is never changed or removed. INSERT OR REPLACE removes a row without firing a DELETE
-- trigger, so writing over an existing id is refused as well. What this cannot stop: OI-33.
CREATE TRIGGER audit_log_is_never_changed BEFORE UPDATE ON audit_log
BEGIN
  SELECT RAISE(ABORT, 'an Audit Log entry is never changed or removed');
END;

CREATE TRIGGER audit_log_is_never_removed BEFORE DELETE ON audit_log
BEGIN
  SELECT RAISE(ABORT, 'an Audit Log entry is never changed or removed');
END;

CREATE TRIGGER audit_log_is_never_replaced BEFORE INSERT ON audit_log
WHEN EXISTS (SELECT 1 FROM audit_log WHERE id = NEW.id)
BEGIN
  SELECT RAISE(ABORT, 'an Audit Log entry is never changed or removed');
END;
