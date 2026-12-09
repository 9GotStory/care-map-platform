-- Owner: Platform Layer. Account management (ADR-0009, ADR-0020; #8).

-- The fixed list of permission sets; there is no role editor. Recreated because
-- SQLite cannot widen a CHECK constraint in place.
CREATE TABLE platform_permission_set_grant_new (
  user_id TEXT NOT NULL REFERENCES platform_user_account (user_id),
  permission_set TEXT NOT NULL CHECK (permission_set IN (
    'event_coordinator', 'registry_steward', 'identifier_reveal', 'identifier_search', 'audit_viewer'
  )),
  PRIMARY KEY (user_id, permission_set)
);
INSERT INTO platform_permission_set_grant_new (user_id, permission_set)
  SELECT user_id, permission_set FROM platform_permission_set_grant;
DROP TABLE platform_permission_set_grant;
ALTER TABLE platform_permission_set_grant_new RENAME TO platform_permission_set_grant;

-- The fixed list of roles. A Service Unit Staff role names its Service Unit; the
-- unit is checked against registry master data once that exists (#9).
CREATE TABLE platform_role_assignment (
  user_id TEXT NOT NULL REFERENCES platform_user_account (user_id),
  role TEXT NOT NULL CHECK (role IN (
    'service_unit_staff', 'district_health_office_staff', 'system_administrator'
  )),
  service_unit_id TEXT,
  PRIMARY KEY (user_id, role),
  CHECK ((role = 'service_unit_staff') = (service_unit_id IS NOT NULL))
);

-- A sign-in with no User Account, kept so that a System Administrator can bind it
-- by the sign-in reference the person reads off the not-approved page. The email
-- is only a cross-check. Rows older than 30 days are removed and no longer bind.
CREATE TABLE platform_pending_sign_in (
  issuer TEXT NOT NULL,
  subject TEXT NOT NULL,
  sign_in_reference TEXT NOT NULL,
  email TEXT,
  last_seen_at TEXT NOT NULL,
  PRIMARY KEY (issuer, subject)
);
CREATE INDEX platform_pending_sign_in_reference ON platform_pending_sign_in (sign_in_reference);
