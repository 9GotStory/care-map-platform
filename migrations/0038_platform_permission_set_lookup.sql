-- Owner: Platform Layer. The permission sets a grant may name (ADR-0009; #79).

-- Every permission set an account may hold, whether or not account management can grant
-- it yet: which it can is the code's to say (src/shared/schemas/access.ts), and a Worker
-- test holds the two lists together. A later migration adds a set with one INSERT here.
CREATE TABLE platform_permission_set (
  permission_set TEXT NOT NULL PRIMARY KEY
);
INSERT INTO platform_permission_set (permission_set) VALUES
  ('event_coordinator'),
  ('registry_steward'),
  ('identifier_reveal'),
  ('identifier_search'),
  ('audit_viewer'),
  ('module_activation_approver'),
  ('delivery_reviewer'),
  ('disposition_approver');

-- The CHECK that listed the sets gives way to a foreign key. SQLite cannot drop a CHECK
-- in place, so the table is replaced one last time, with the same rows.
CREATE TABLE platform_permission_set_grant_new (
  user_id TEXT NOT NULL REFERENCES platform_user_account (user_id),
  permission_set TEXT NOT NULL REFERENCES platform_permission_set (permission_set),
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
