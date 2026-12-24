import { applyD1Migrations } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { expect, it } from 'vitest';
import { seedAccount } from './test/accounts';

/**
 * Migration 0038 as an upgrade from 0037 (#79): the grant table is replaced, and nothing it
 * held or did is lost. Every other test covers it on a fresh database. Synthetic Data only.
 */
it('keeps every grant, and a change of grants still moves the access version', async () => {
  const db = env.UPGRADE_DB!;
  const migrations = env.TEST_MIGRATIONS!;
  const before = migrations.filter(({ name }) => name < '0038');
  expect(before.length).toBe(37);
  await applyD1Migrations(db, before);

  const everySet = [
    'audit_viewer',
    'delivery_reviewer',
    'disposition_approver',
    'event_coordinator',
    'identifier_reveal',
    'identifier_search',
    'module_activation_approver',
    'registry_steward',
  ];
  const account = (userId: string, permissionSets: string[]) =>
    seedAccount(db, {
      userId,
      displayName: 'ผู้ถือสิทธิ์ ทดสอบ',
      status: 'approved',
      issuer: 'test',
      subject: userId,
      permissionSets,
    });
  await account('holds-all', everySet);
  await account('holds-one', ['audit_viewer']);
  await account('holds-none', []);

  const grants = async () =>
    (
      await db
        .prepare(
          `SELECT user_id, permission_set FROM platform_permission_set_grant
            ORDER BY user_id, permission_set`,
        )
        .all()
    ).results;
  const versions = async () =>
    (
      await db
        .prepare('SELECT user_id, access_version FROM platform_user_account ORDER BY user_id')
        .all()
    ).results;
  const versionsBefore = await versions();

  await applyD1Migrations(db, migrations);

  expect(await grants()).toEqual([
    ...everySet.map((set) => ({ user_id: 'holds-all', permission_set: set })),
    { user_id: 'holds-one', permission_set: 'audit_viewer' },
  ]);
  // The upgrade is not itself a change of anyone's access.
  expect(await versions()).toEqual(versionsBefore);

  const versionOfHoldsOne = async () =>
    db
      .prepare("SELECT access_version FROM platform_user_account WHERE user_id = 'holds-one'")
      .first<number>('access_version');
  const start = (await versionOfHoldsOne())!;
  await db
    .prepare(
      `INSERT INTO platform_permission_set_grant (user_id, permission_set)
       VALUES ('holds-one', 'registry_steward')`,
    )
    .run();
  expect(await versionOfHoldsOne()).toBe(start + 1);
  await db
    .prepare(
      `UPDATE platform_permission_set_grant SET permission_set = 'event_coordinator'
        WHERE user_id = 'holds-one' AND permission_set = 'registry_steward'`,
    )
    .run();
  expect(await versionOfHoldsOne()).toBe(start + 2);
  await db
    .prepare(
      `DELETE FROM platform_permission_set_grant
        WHERE user_id = 'holds-one' AND permission_set = 'event_coordinator'`,
    )
    .run();
  expect(await versionOfHoldsOne()).toBe(start + 3);
});
