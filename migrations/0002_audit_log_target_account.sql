-- The User Account an entry is about, when a System Administrator manages it. NULL for any other
-- action. It names the account by its id, as `user_account_id` names whoever acted.
ALTER TABLE audit_log ADD COLUMN target_user_account_id INTEGER REFERENCES user_account (id);
