-- Owner: Platform Layer (ADR-0013, ADR-0014). User Accounts and their External Identities (ADR-0020).
CREATE TABLE platform_user_account (
  user_id TEXT PRIMARY KEY,
  display_name TEXT NOT NULL CHECK (length(trim(display_name)) > 0),
  status TEXT NOT NULL CHECK (status IN ('approved', 'suspended')),
  last_sign_in_at TEXT
);

-- An External Identity is the (issuer, subject) of a Verified Identity. An email never links an account.
CREATE TABLE platform_external_identity (
  issuer TEXT NOT NULL,
  subject TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES platform_user_account (user_id),
  PRIMARY KEY (issuer, subject)
);
