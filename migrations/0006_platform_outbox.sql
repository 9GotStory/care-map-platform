-- Owner: Platform Layer. The transactional outbox (ADR-0013; #11).

-- Each Domain Event, written in the same batch as the change it describes. The
-- payload holds references and types only: no health data or identifiers.
CREATE TABLE platform_outbox_event (
  event_id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  schema_version INTEGER NOT NULL CHECK (schema_version >= 1),
  aggregate_id TEXT NOT NULL,
  aggregate_version INTEGER NOT NULL CHECK (aggregate_version >= 1),
  occurred_at TEXT NOT NULL,
  payload TEXT NOT NULL,
  -- Set once a delivery has been opened for every subscriber of its type.
  fanned_out_at TEXT
);

CREATE INDEX platform_outbox_event_not_fanned_out
  ON platform_outbox_event (occurred_at) WHERE fanned_out_at IS NULL;

-- The delivery of one event to one subscribing Module, with its state.
CREATE TABLE platform_outbox_delivery (
  event_id TEXT NOT NULL REFERENCES platform_outbox_event (event_id),
  subscriber TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('pending', 'delivered', 'retrying', 'failed')),
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  next_attempt_at TEXT NOT NULL,
  last_attempt_at TEXT,
  -- A code only: never an error message, which could carry data.
  last_error_code TEXT,
  PRIMARY KEY (event_id, subscriber)
);

CREATE INDEX platform_outbox_delivery_due
  ON platform_outbox_delivery (next_attempt_at) WHERE state IN ('pending', 'retrying');

-- The idempotency record: written in the same batch as the subscriber's effect,
-- so an event already handled cannot take effect twice (BEH-013).
CREATE TABLE platform_outbox_processed (
  event_id TEXT NOT NULL,
  subscriber TEXT NOT NULL,
  processed_at TEXT NOT NULL,
  PRIMARY KEY (event_id, subscriber)
);

-- The delivery reviewer is held but not yet grantable from account management:
-- OI-52 has not named its holder, so only fixtures give it. Recreated because
-- SQLite cannot widen a CHECK constraint in place.
CREATE TABLE platform_permission_set_grant_new (
  user_id TEXT NOT NULL REFERENCES platform_user_account (user_id),
  permission_set TEXT NOT NULL CHECK (permission_set IN (
    'event_coordinator', 'registry_steward', 'identifier_reveal', 'identifier_search', 'audit_viewer',
    'module_activation_approver', 'delivery_reviewer'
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
