import { applyD1Migrations } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { expect, it } from 'vitest';
import { villageValuesKey } from './modules/registry/people/village-check';

/**
 * Migration 0017 as an upgrade from 0016 (ADR-0014; #55): the items raised before it
 * are carried over. Every other test covers it on a fresh database. Synthetic Data only.
 */
it('carries over the item opened first for each house, questioning the values the check would', async () => {
  const db = env.UPGRADE_DB!;
  const migrations = env.TEST_MIGRATIONS!;
  const before = migrations.filter(({ name }) => name < '0017');
  expect(before.length).toBe(16);
  await applyD1Migrations(db, before);
  const evidence = (addressVersion: number) =>
    JSON.stringify({ addressVersion, villageCode: '99017001', locatedSubdistrictCode: '990171' });
  const at = (day: number) => `2026-12-0${day}T00:00:00.000Z`;
  await db.batch([
    db.prepare("INSERT INTO registry_subdistrict (code) VALUES ('990170')"),
    db.prepare(
      `INSERT INTO registry_village (code, subdistrict_code, village_number)
       VALUES ('99017001', '990170', 1)`,
    ),
    db.prepare(
      `INSERT INTO registry_dwelling (dwelling_id, created_at, created_by)
       VALUES ('house', '${at(1)}', 'test')`,
    ),
    db.prepare(
      `INSERT INTO registry_dwelling_address_version (dwelling_id, version, house_number,
         village_code, location_state, latitude, longitude, effective_from, recorded_at,
         recorded_by, source)
       VALUES ('house', 1, '1', '99017001', 'unverified', 0.05, 0.15, '${at(1)}', '${at(1)}',
               'test', 'registration')`,
    ),
  ]);
  const raise = (itemId: string, version: number, openedAt: string) =>
    db
      .prepare(
        `INSERT INTO registry_data_quality_review_item (item_id, item_type, item_type_version,
           subject_kind, subject_id, evidence, origin, opened_at, opened_by)
         VALUES (?, 'village_location_mismatch', 1, 'dwelling', 'house', ?, 'registry', ?, 'test')`,
      )
      .bind(itemId, evidence(version), openedAt);
  await db.batch([raise('first', 1, at(1)), raise('second', 1, at(2))]);

  await applyD1Migrations(db, migrations);

  const { results } = await db
    .prepare('SELECT item_id, subject_id, values_key, opened_at FROM registry_work_item')
    .all();
  const key = '99017001|50000|150000';
  expect(results).toEqual([
    { item_id: 'first', subject_id: 'house', values_key: key, opened_at: at(1) },
  ]);
  expect(
    villageValuesKey('99017001', { state: 'unverified', latitude: 0.05, longitude: 0.15 }),
  ).toBe(key);
});
