-- Owner: Platform Layer. The last System Administrator is kept (ADR-0041).

-- Taking the System Administrator role from an approved account aborts the whole
-- batch it is in when no approved account would hold the role afterwards. Checked
-- inside the batch, so of two changes that race, only one can take effect.
CREATE TRIGGER platform_role_assignment_delete_keeps_a_system_administrator
AFTER DELETE ON platform_role_assignment
WHEN OLD.role = 'system_administrator'
  AND EXISTS (
    SELECT 1 FROM platform_user_account
     WHERE user_id = OLD.user_id AND status = 'approved')
  AND NOT EXISTS (
    SELECT 1 FROM platform_role_assignment r
      JOIN platform_user_account a ON a.user_id = r.user_id
     WHERE r.role = 'system_administrator' AND a.status = 'approved')
BEGIN
  SELECT RAISE(ABORT, 'last system administrator');
END;

-- The same when a row is changed where it stands, to another role or another account.
-- No route does this; it is guarded for any later path. A change that keeps the role
-- on the account (its Service Unit, say) leaves an approved holder and passes.
CREATE TRIGGER platform_role_assignment_update_keeps_a_system_administrator
AFTER UPDATE ON platform_role_assignment
WHEN OLD.role = 'system_administrator'
  AND EXISTS (
    SELECT 1 FROM platform_user_account
     WHERE user_id = OLD.user_id AND status = 'approved')
  AND NOT EXISTS (
    SELECT 1 FROM platform_role_assignment r
      JOIN platform_user_account a ON a.user_id = r.user_id
     WHERE r.role = 'system_administrator' AND a.status = 'approved')
BEGIN
  SELECT RAISE(ABORT, 'last system administrator');
END;

-- The same when such an account stops being approved, whatever it becomes:
-- suspended now, or any status a later migration adds.
CREATE TRIGGER platform_user_account_status_keeps_a_system_administrator
AFTER UPDATE OF status ON platform_user_account
WHEN OLD.status = 'approved' AND NEW.status <> 'approved'
  AND EXISTS (
    SELECT 1 FROM platform_role_assignment
     WHERE user_id = NEW.user_id AND role = 'system_administrator')
  AND NOT EXISTS (
    SELECT 1 FROM platform_role_assignment r
      JOIN platform_user_account a ON a.user_id = r.user_id
     WHERE r.role = 'system_administrator' AND a.status = 'approved')
BEGIN
  SELECT RAISE(ABORT, 'last system administrator');
END;
