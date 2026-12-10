-- Owner: Platform Layer. The two-person rule (ADR-0038).

-- Every change to an account's status, roles, permission sets or sign-ins moves
-- its version on, so a Grant Request can tell whether the account has changed
-- since it was made.
ALTER TABLE platform_user_account ADD COLUMN access_version INTEGER NOT NULL DEFAULT 0;

CREATE TRIGGER platform_user_account_status_changed
AFTER UPDATE OF status ON platform_user_account
WHEN OLD.status IS NOT NEW.status
BEGIN
  UPDATE platform_user_account SET access_version = access_version + 1
   WHERE user_id = NEW.user_id;
END;

CREATE TRIGGER platform_role_assignment_insert_moves_version
AFTER INSERT ON platform_role_assignment
BEGIN
  UPDATE platform_user_account SET access_version = access_version + 1
   WHERE user_id = NEW.user_id;
END;

CREATE TRIGGER platform_role_assignment_update_moves_version
AFTER UPDATE ON platform_role_assignment
BEGIN
  UPDATE platform_user_account SET access_version = access_version + 1
   WHERE user_id = NEW.user_id;
END;

CREATE TRIGGER platform_role_assignment_delete_moves_version
AFTER DELETE ON platform_role_assignment
BEGIN
  UPDATE platform_user_account SET access_version = access_version + 1
   WHERE user_id = OLD.user_id;
END;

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

CREATE TRIGGER platform_external_identity_insert_moves_version
AFTER INSERT ON platform_external_identity
BEGIN
  UPDATE platform_user_account SET access_version = access_version + 1
   WHERE user_id = NEW.user_id;
END;

CREATE TRIGGER platform_external_identity_update_moves_version
AFTER UPDATE ON platform_external_identity
BEGIN
  UPDATE platform_user_account SET access_version = access_version + 1
   WHERE user_id = NEW.user_id;
END;

CREATE TRIGGER platform_external_identity_delete_moves_version
AFTER DELETE ON platform_external_identity
BEGIN
  UPDATE platform_user_account SET access_version = access_version + 1
   WHERE user_id = OLD.user_id;
END;

-- A change that would give a System Administrator or Audit Viewer grant waits
-- here until another System Administrator decides it: a change of access, the
-- reactivation of a suspended account that holds such a grant, or linking a
-- further sign-in to one. An account has at most one pending request.
CREATE TABLE platform_grant_request (
  request_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES platform_user_account (user_id),
  kind TEXT NOT NULL CHECK (kind IN ('access', 'reactivation', 'identity')),
  proposed_access TEXT NOT NULL,
  -- The account's version when the request was made; approval is refused once
  -- the account has changed (ADR-0038).
  base_version INTEGER NOT NULL,
  -- The sign-in an identity request would link, and the email it was checked
  -- against; kept only while the request waits (ADR-0037).
  identity_issuer TEXT,
  identity_subject TEXT,
  identity_email TEXT,
  reason TEXT NOT NULL,
  requested_by TEXT NOT NULL REFERENCES platform_user_account (user_id),
  requested_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  decided_by TEXT REFERENCES platform_user_account (user_id),
  decided_at TEXT,
  decision_reason TEXT,
  CHECK ((status = 'pending') = (decided_by IS NULL)),
  CHECK (status <> 'pending'
    OR (kind = 'identity') = (identity_issuer IS NOT NULL AND identity_subject IS NOT NULL)),
  CHECK (status = 'pending'
    OR (identity_issuer IS NULL AND identity_subject IS NULL AND identity_email IS NULL))
);
CREATE UNIQUE INDEX platform_grant_request_one_pending
  ON platform_grant_request (user_id) WHERE status = 'pending';

-- A decision is final. Deciding a request that is no longer pending aborts the
-- whole batch it is in, so a grant never lands beside a rejection that won a race.
CREATE TRIGGER platform_grant_request_decided_once
BEFORE UPDATE OF status ON platform_grant_request
WHEN OLD.status <> 'pending'
BEGIN
  SELECT RAISE(ABORT, 'grant request already decided');
END;

-- An approval stands only on the account as the request found it, and only while
-- the one who asked is still an approved System Administrator. Checked inside the
-- approving batch, so nothing can slip in between the check and the change.
CREATE TRIGGER platform_grant_request_approved_as_asked
BEFORE UPDATE OF status ON platform_grant_request
WHEN NEW.status = 'approved' AND (
  (SELECT access_version FROM platform_user_account WHERE user_id = OLD.user_id)
    <> OLD.base_version
  OR NOT EXISTS (
    SELECT 1 FROM platform_user_account a
      JOIN platform_role_assignment r ON r.user_id = a.user_id
     WHERE a.user_id = OLD.requested_by AND a.status = 'approved'
       AND r.role = 'system_administrator'))
BEGIN
  SELECT RAISE(ABORT, 'grant request stale');
END;
