-- Owner: Platform Layer. Permission sets given to a User Account (ADR-0009, ADR-0020).
-- More sets are added as their tickets are built; the full model is OI-52.
CREATE TABLE platform_permission_set_grant (
  user_id TEXT NOT NULL REFERENCES platform_user_account (user_id),
  permission_set TEXT NOT NULL CHECK (permission_set IN ('audit_viewer')),
  PRIMARY KEY (user_id, permission_set)
);

-- Owner: Platform Layer. The Audit Log (ADR-0029): references only, never an identifier,
-- blind index, health data or before-and-after value (BEH-050).
CREATE TABLE platform_audit_entry (
  audit_event_id TEXT PRIMARY KEY,
  occurred_at TEXT NOT NULL,
  actor_type TEXT NOT NULL CHECK (actor_type IN ('user', 'system')),
  actor_id TEXT NOT NULL,
  action TEXT NOT NULL,
  module_id TEXT NOT NULL,
  target_reference TEXT,
  authorization_context TEXT NOT NULL,
  outcome TEXT NOT NULL CHECK (outcome IN ('granted', 'refused', 'failed')),
  reason TEXT,
  details TEXT,
  correlation_id TEXT NOT NULL
);

CREATE INDEX platform_audit_entry_occurred_at ON platform_audit_entry (occurred_at DESC);

-- Append-only (BEH-049). Tamper evidence follows OI-33.
CREATE TRIGGER platform_audit_entry_no_update BEFORE UPDATE ON platform_audit_entry
BEGIN
  SELECT RAISE(ABORT, 'the Audit Log is append-only');
END;

CREATE TRIGGER platform_audit_entry_no_delete BEFORE DELETE ON platform_audit_entry
BEGIN
  SELECT RAISE(ABORT, 'the Audit Log is append-only');
END;
