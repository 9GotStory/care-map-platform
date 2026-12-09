import { env } from 'cloudflare:workers';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApp, type AppDependencies } from './app';
import { seedAccount } from './test/accounts';

const BASE = 'https://caremap.test';
const VIEWER = { 'X-Test-Identity': 'test|audit-viewer' };
const STAFF = { 'X-Test-Identity': 'test|unit-staff' };

interface AuditEntry {
  actorId: string;
  action: string;
  moduleId: string;
  outcome: 'granted' | 'refused' | 'failed';
  targetReference: string | null;
  occurredAt: string;
  correlationId: string;
}

function search(
  headers: Record<string, string>,
  body: Record<string, unknown> = {},
  dependencies: AppDependencies = {},
) {
  return createApp(dependencies).request(
    `${BASE}/api/audit/search`,
    {
      method: 'POST',
      headers: {
        ...headers,
        Origin: BASE,
        'X-Care-Map-Request': '1',
        'content-type': 'application/json',
      },
      body: JSON.stringify(body),
    },
    env,
  );
}

beforeAll(async () => {
  await seedAccount(env.DB, {
    userId: '0b9f6a2e-0000-4000-8000-0000000000a1',
    displayName: 'ผู้ตรวจสอบ สมมุติ',
    status: 'approved',
    issuer: 'test',
    subject: 'audit-viewer',
    permissionSets: ['audit_viewer'],
  });
  await seedAccount(env.DB, {
    userId: '0b9f6a2e-0000-4000-8000-0000000000b1',
    displayName: 'เจ้าหน้าที่ ทดสอบ',
    status: 'approved',
    issuer: 'test',
    subject: 'unit-staff',
  });
});

describe('the Audit Log and the Audit Viewer', () => {
  it('refuses an account without the Audit Viewer permission and records the refusal', async () => {
    const refused = await search(STAFF);
    expect(refused.status).toBe(403);
    expect(((await refused.json()) as { error: { code: string } }).error.code).toBe('FORBIDDEN');

    const response = await search(VIEWER, {
      filters: { actorId: '0b9f6a2e-0000-4000-8000-0000000000b1', outcome: 'refused' },
    });
    expect(response.status).toBe(200);
    const { entries } = (await response.json()) as { entries: AuditEntry[] };
    expect(entries).toEqual([
      expect.objectContaining({
        actorId: '0b9f6a2e-0000-4000-8000-0000000000b1',
        action: 'audit.search',
        moduleId: 'platform',
        outcome: 'refused',
      }),
    ]);
  });

  it("records the Audit Viewer's own reads, with the filters and result count", async () => {
    await search(VIEWER, { filters: { moduleId: 'registry' } });
    const response = await search(VIEWER, {
      filters: { actorId: '0b9f6a2e-0000-4000-8000-0000000000a1', outcome: 'granted' },
    });
    const { entries } = (await response.json()) as { entries: AuditEntry[] };
    expect(entries[0]).toEqual(
      expect.objectContaining({ action: 'audit.search', outcome: 'granted', moduleId: 'platform' }),
    );
    expect(response.headers.get('X-Correlation-Id')).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('discloses nothing when the read cannot be audited (BEH-047)', async () => {
    const failingSink = {
      statementFor: () => {
        throw new Error('audit store unreachable');
      },
    };
    const response = await search(VIEWER, {}, { auditSink: failingSink });
    expect(response.status).toBe(503);
    const body = (await response.json()) as Record<string, unknown>;
    expect(body).toEqual({
      error: {
        code: 'AUDIT_UNAVAILABLE',
        message: 'The Audit Log is unavailable; nothing was saved or shown',
      },
    });
  });

  it('offers no way to edit or delete an audit entry (BEH-049)', async () => {
    for (const method of ['PUT', 'PATCH', 'DELETE']) {
      const response = await createApp().request(
        `${BASE}/api/audit/entries/any-entry`,
        { method, headers: { ...VIEWER, Origin: BASE, 'X-Care-Map-Request': '1' } },
        env,
      );
      expect(response.status).toBe(404);
    }
  });

  it('filters by period and pages the results, newest first', async () => {
    const at = (iso: string) => ({ now: () => Date.parse(iso) });
    await search(VIEWER, { filters: { action: 'marker-a' } }, at('2026-01-10T09:00:00.000Z'));
    await search(VIEWER, { filters: { action: 'marker-b' } }, at('2026-01-11T09:00:00.000Z'));

    const response = await search(VIEWER, { filters: { from: '2026-01-11', to: '2026-01-11' } });
    const body = (await response.json()) as { entries: AuditEntry[]; total: number };
    expect(body.total).toBe(1);
    expect(body.entries[0]?.occurredAt).toBe('2026-01-11T09:00:00.000Z');
  });

  it('serves pages of 50 entries', async () => {
    const at = { now: () => Date.parse('2026-02-01T09:00:00.000Z') };
    for (let i = 0; i < 51; i += 1) await search(VIEWER, {}, at);
    const filters = { from: '2026-02-01', to: '2026-02-01' };

    const first = (await (await search(VIEWER, { filters })).json()) as {
      entries: AuditEntry[];
      total: number;
      pageSize: number;
    };
    const second = (await (await search(VIEWER, { filters, page: 2 })).json()) as {
      entries: AuditEntry[];
    };
    expect(first).toEqual(expect.objectContaining({ total: 51, pageSize: 50 }));
    expect(first.entries).toHaveLength(50);
    expect(second.entries).toHaveLength(1);
  });

  it('records a list read with its filters and result count, never the entries shown (OI-37)', async () => {
    const at = { now: () => Date.parse('2026-03-01T09:00:00.000Z') };
    await search(VIEWER, { filters: { moduleId: 'registry' } }, at);
    const response = await search(VIEWER, { filters: { from: '2026-03-01', to: '2026-03-01' } });
    const { entries } = (await response.json()) as {
      entries: (AuditEntry & { details: unknown })[];
    };
    expect(entries[0]?.details).toEqual({
      list: 'audit-log',
      filters: { moduleId: 'registry', page: 1 },
      resultCount: 0,
    });
  });

  it('records the refusal even when a refused search is malformed', async () => {
    await search(
      STAFF,
      { filters: { nationalId: 'x' } },
      { now: () => Date.parse('2026-04-01T09:00:00.000Z') },
    );
    const response = await search(VIEWER, {
      filters: {
        actorId: '0b9f6a2e-0000-4000-8000-0000000000b1',
        from: '2026-04-01',
        to: '2026-04-01',
      },
    });
    const { entries } = (await response.json()) as { entries: AuditEntry[] };
    expect(entries).toEqual([expect.objectContaining({ outcome: 'refused' })]);
  });

  it('refuses a search with an unknown filter', async () => {
    const response = await search(VIEWER, { filters: { nationalId: 'x' } });
    expect(response.status).toBe(400);
  });
});
