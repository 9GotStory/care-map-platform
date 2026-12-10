-- Owner: Platform Layer. The two-person rule (ADR-0038).

-- A change that would give a System Administrator or Audit Viewer grant waits
-- here until another System Administrator decides it: a change of access, the
-- reactivation of a suspended account that holds such a grant, or linking a
-- further sign-in to one. An account has at most one pending request.
CREATE TABLE platform_grant_request (
  request_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES platform_user_account (user_id),
  kind TEXT NOT NULL CHECK (kind IN ('access', 'reactivation', 'identity')),
  proposed_access TEXT NOT NULL,
  -- The account's status and access when the request was made; approval is
  -- refused once they have changed (ADR-0038).
  base_state TEXT NOT NULL,
  -- The sign-in an identity request would link.
  identity_issuer TEXT,
  identity_subject TEXT,
  reason TEXT NOT NULL,
  requested_by TEXT NOT NULL REFERENCES platform_user_account (user_id),
  requested_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  decided_by TEXT REFERENCES platform_user_account (user_id),
  decided_at TEXT,
  decision_reason TEXT,
  CHECK ((status = 'pending') = (decided_by IS NULL)),
  CHECK ((kind = 'identity') = (identity_issuer IS NOT NULL AND identity_subject IS NOT NULL))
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
