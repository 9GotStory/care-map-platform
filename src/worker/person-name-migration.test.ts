import { applyD1Migrations } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { expect, it } from 'vitest';
import { insertPersonWithoutResidence } from './test/registry';

/**
 * Migration 0039 as an upgrade from 0038 (#110), on a database that already holds a name. Every
 * other test covers it on a fresh database. Synthetic Data only (ADR-0018).
 */
it('leaves a name recorded before it as it was, with no part of it worked out', async () => {
  const db = env.UPGRADE_DB!;
  const migrations = env.TEST_MIGRATIONS!;
  const before = migrations.filter(({ name }) => name < '0039');
  expect(before.length).toBe(38);
  await applyD1Migrations(db, before);
  await insertPersonWithoutResidence(db, 'before', 'นางสมมติ ก่อนแยกส่วน');

  await applyD1Migrations(db, migrations);

  expect(
    await db
      .prepare(
        `SELECT full_name, name_title, given_name, family_name, name_sort_key
           FROM registry_person_identity_version`,
      )
      .all(),
  ).toMatchObject({
    results: [
      {
        full_name: 'นางสมมติ ก่อนแยกส่วน',
        name_title: null,
        given_name: null,
        family_name: null,
        name_sort_key: null,
      },
    ],
  });
});
