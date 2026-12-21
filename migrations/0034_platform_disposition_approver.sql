-- Owner: Platform Layer (ADR-0011; #25). The permission set that approves a Data Disposition.
-- Its holder is still open (OI-52), so account management cannot grant it: only fixtures do.
--
-- A CHECK cannot be widened in place, so the table is replaced with the same rows.
CREATE TABLE platform_permission_set_grant_new (
  user_id TEXT NOT NULL REFERENCES platform_user_account (user_id),
  permission_set TEXT NOT NULL CHECK (permission_set IN (
    'event_coordinator', 'registry_steward', 'identifier_reveal', 'identifier_search', 'audit_viewer',
    'module_activation_approver', 'delivery_reviewer', 'disposition_approver'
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
