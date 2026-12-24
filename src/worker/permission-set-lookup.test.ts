import { HELD_PERMISSION_SETS } from '@shared/schemas/access';
import { env } from 'cloudflare:workers';
import { afterEach, beforeAll, expect, it } from 'vitest';
import { seedAccount } from './test/accounts';

/**
 * The permission sets the database knows (ADR-0009; #79): a lookup table that a later
 * migration adds a set to with one INSERT. Synthetic Data only.
 */

const HOLDER = 'permission-set-holder';

const grant = (permissionSet: string) =>
  env.DB.prepare(
    'INSERT INTO platform_permission_set_grant (user_id, permission_set) VALUES (?, ?)',
  ).bind(HOLDER, permissionSet);

async function heldSets(): Promise<string[]> {
  const { results } = await env.DB.prepare(
    `SELECT permission_set FROM platform_permission_set_grant
      WHERE user_id = ? ORDER BY permission_set`,
  )
    .bind(HOLDER)
    .all<{ permission_set: string }>();
  return results.map((row) => row.permission_set);
}

beforeAll(async () => {
  await seedAccount(env.DB, {
    userId: HOLDER,
    displayName: 'ผู้ถือสิทธิ์ ทดสอบ',
    status: 'approved',
    issuer: 'test',
    subject: HOLDER,
  });
});

afterEach(async () => {
  await env.DB.batch([
    env.DB.prepare('DELETE FROM platform_permission_set_grant WHERE user_id = ?').bind(HOLDER),
    env.DB.prepare(
      "DELETE FROM platform_permission_set WHERE permission_set = 'synthetic_added_set'",
    ),
  ]);
});

it('knows exactly the permission sets the code declares', async () => {
  const { results } = await env.DB.prepare(
    'SELECT permission_set FROM platform_permission_set ORDER BY permission_set',
  ).all<{ permission_set: string }>();

  expect(results.map((row) => row.permission_set)).toEqual([...HELD_PERMISSION_SETS].sort());
});

it('lets an account hold a set once one INSERT has added it to the lookup table', async () => {
  await env.DB.prepare(
    "INSERT INTO platform_permission_set (permission_set) VALUES ('synthetic_added_set')",
  ).run();
  await grant('synthetic_added_set').run();

  expect(await heldSets()).toEqual(['synthetic_added_set']);
});

it('refuses a grant of a permission set it does not know', async () => {
  await expect(grant('synthetic_unknown_set').run()).rejects.toThrow(
    'FOREIGN KEY constraint failed',
  );
  expect(await heldSets()).toEqual([]);
});

it('takes a grant of every permission set the code declares', async () => {
  await env.DB.batch(HELD_PERMISSION_SETS.map(grant));
  expect(await heldSets()).toEqual([...HELD_PERMISSION_SETS].sort());
});
