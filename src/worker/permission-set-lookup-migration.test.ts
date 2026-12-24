import { applyD1Migrations } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { expect, it } from 'vitest';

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

  // Every set 0037 knew, written out: a later set is no part of this upgrade.
  const grantsBefore = [
    ['holds-all', 'audit_viewer'],
    ['holds-all', 'delivery_reviewer'],
    ['holds-all', 'disposition_approver'],
    ['holds-all', 'event_coordinator'],
    ['holds-all', 'identifier_reveal'],
    ['holds-all', 'identifier_search'],
    ['holds-all', 'module_activation_approver'],
    ['holds-all', 'registry_steward'],
    ['holds-one', 'audit_viewer'],
  ];
  await db.batch([
    db.prepare(
      `INSERT INTO platform_user_account (user_id, display_name, status)
       VALUES ('holds-all', 'ผู้ถือสิทธิ์ทุกชุด ทดสอบ', 'approved'),
              ('holds-one', 'ผู้ถือสิทธิ์ชุดเดียว ทดสอบ', 'approved')`,
    ),
    ...grantsBefore.map((grant) =>
      db
        .prepare(
          'INSERT INTO platform_permission_set_grant (user_id, permission_set) VALUES (?, ?)',
        )
        .bind(...grant),
    ),
  ]);
  const accessVersions = async () => {
    const { results } = await db
      .prepare('SELECT user_id, access_version FROM platform_user_account ORDER BY user_id')
      .all<{ user_id: string; access_version: number }>();
    return results.map((row) => [row.user_id, row.access_version]);
  };
  const versionsBefore = [
    ['holds-all', 8],
    ['holds-one', 1],
  ];
  expect(await accessVersions()).toEqual(versionsBefore);

  await applyD1Migrations(db, migrations);

  const { results } = await db
    .prepare(
      `SELECT user_id, permission_set FROM platform_permission_set_grant
        ORDER BY user_id, permission_set`,
    )
    .all<{ user_id: string; permission_set: string }>();
  expect(results.map((row) => [row.user_id, row.permission_set])).toEqual(grantsBefore);
  // The upgrade is not itself a change of anyone's access.
  expect(await accessVersions()).toEqual(versionsBefore);

  await db
    .prepare(
      `INSERT INTO platform_permission_set_grant (user_id, permission_set)
       VALUES ('holds-one', 'registry_steward')`,
    )
    .run();
  expect(await accessVersions()).toEqual([
    ['holds-all', 8],
    ['holds-one', 2],
  ]);
  await db
    .prepare(
      `UPDATE platform_permission_set_grant SET permission_set = 'event_coordinator'
        WHERE user_id = 'holds-one' AND permission_set = 'registry_steward'`,
    )
    .run();
  expect(await accessVersions()).toEqual([
    ['holds-all', 8],
    ['holds-one', 3],
  ]);
  await db
    .prepare(
      `DELETE FROM platform_permission_set_grant
        WHERE user_id = 'holds-one' AND permission_set = 'event_coordinator'`,
    )
    .run();
  expect(await accessVersions()).toEqual([
    ['holds-all', 8],
    ['holds-one', 4],
  ]);
});
