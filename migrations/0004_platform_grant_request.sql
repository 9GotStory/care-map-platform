-- Owner: Platform Layer. The two-person rule (ADR-0038).

-- A change that would give a System Administrator or Audit Viewer grant waits
-- here until another System Administrator decides it: a change of access, or the
-- reactivation of a suspended account that holds such a grant. An account has at
-- most one pending request.
CREATE TABLE platform_grant_request (
  request_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES platform_user_account (user_id),
  kind TEXT NOT NULL CHECK (kind IN ('access', 'reactivation')),
  proposed_access TEXT NOT NULL,
  reason TEXT NOT NULL,
  requested_by TEXT NOT NULL REFERENCES platform_user_account (user_id),
  requested_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  decided_by TEXT REFERENCES platform_user_account (user_id),
  decided_at TEXT,
  decision_reason TEXT,
  CHECK ((status = 'pending') = (decided_by IS NULL))
);
CREATE UNIQUE INDEX platform_grant_request_one_pending
  ON platform_grant_request (user_id) WHERE status = 'pending';
