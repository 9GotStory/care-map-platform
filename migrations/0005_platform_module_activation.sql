-- Owner: Platform Layer. Module Activation Status (ADR-0015; #10).

-- The module activation approver is held but not yet grantable from account
-- management: OI-52 has not named its holder. Recreated because SQLite cannot
-- widen a CHECK constraint in place.
CREATE TABLE platform_permission_set_grant_new (
  user_id TEXT NOT NULL REFERENCES platform_user_account (user_id),
  permission_set TEXT NOT NULL CHECK (permission_set IN (
    'event_coordinator', 'registry_steward', 'identifier_reveal', 'identifier_search', 'audit_viewer',
    'module_activation_approver'
  )),
  PRIMARY KEY (user_id, permission_set)
);
INSERT INTO platform_permission_set_grant_new (user_id, permission_set)
  SELECT user_id, permission_set FROM platform_permission_set_grant;
DROP TABLE platform_permission_set_grant;
ALTER TABLE platform_permission_set_grant_new RENAME TO platform_permission_set_grant;

-- Dropping the table dropped its triggers: put back 0004's, so every change of
-- permission sets still moves the account's access version (ADR-0038).
CREATE TRIGGER platform_permission_set_grant_insert_moves_version
AFTER INSERT ON platform_permission_set_grant
BEGIN
  UPDATE platform_user_account SET access_version = access_version + 1
   WHERE user_id = NEW.user_id;
END;

CREATE TRIGGER platform_permission_set_grant_update_moves_version
AFTER UPDATE ON platform_permission_set_grant
BEGIN
  UPDATE platform_user_account SET access_version = access_version + 1
   WHERE user_id = NEW.user_id;
END;

CREATE TRIGGER platform_permission_set_grant_delete_moves_version
AFTER DELETE ON platform_permission_set_grant
BEGIN
  UPDATE platform_user_account SET access_version = access_version + 1
   WHERE user_id = OLD.user_id;
END;

-- Each approved change of a Module's status, with its evidence. A Module with no
-- row is Not Activated; its current status is that of its latest row. The
-- sequence makes two changes from the same status collide instead of both landing.
CREATE TABLE platform_module_status_change (
  module_id TEXT NOT NULL,
  sequence INTEGER NOT NULL CHECK (sequence >= 1),
  from_status TEXT NOT NULL CHECK (from_status IN ('not_activated', 'activated', 'suspended')),
  to_status TEXT NOT NULL CHECK (to_status IN ('activated', 'suspended', 'retired')),
  processing_declaration_version TEXT NOT NULL,
  -- A JSON array of review and approval references: references only, never personal data.
  review_references TEXT NOT NULL,
  reason TEXT NOT NULL,
  approved_by TEXT NOT NULL REFERENCES platform_user_account (user_id),
  changed_at TEXT NOT NULL,
  PRIMARY KEY (module_id, sequence)
);

-- The history is kept as it happened.
CREATE TRIGGER platform_module_status_change_no_update
BEFORE UPDATE ON platform_module_status_change
BEGIN
  SELECT RAISE(ABORT, 'the module status history is append-only');
END;

CREATE TRIGGER platform_module_status_change_no_delete
BEFORE DELETE ON platform_module_status_change
BEGIN
  SELECT RAISE(ABORT, 'the module status history is append-only');
END;
