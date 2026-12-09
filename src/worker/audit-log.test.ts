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

  it('refuses, in the database itself, any edit or deletion of an audit entry (BEH-049)', async () => {
    await search(VIEWER);
    const before = await env.DB.prepare('SELECT COUNT(*) AS n FROM platform_audit_entry').first<{
      n: number;
    }>();
    await expect(
      env.DB.prepare("UPDATE platform_audit_entry SET outcome = 'granted'").run(),
    ).rejects.toThrow(/append-only/);
    await expect(env.DB.prepare('DELETE FROM platform_audit_entry').run()).rejects.toThrow(
      /append-only/,
    );
    const after = await env.DB.prepare('SELECT COUNT(*) AS n FROM platform_audit_entry').first<{
      n: number;
    }>();
    expect(after?.n).toBe(before?.n);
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

  it('records why a search was refused, malformed searches by a viewer included', async () => {
    const at = { now: () => Date.parse('2026-06-01T09:00:00.000Z') };
    await search(STAFF, {}, at);
    await search(VIEWER, { filters: { nationalId: 'x' } }, at);
    const response = await search(VIEWER, {
      filters: { outcome: 'refused', from: '2026-06-01', to: '2026-06-01' },
    });
    const { entries } = (await response.json()) as { entries: (AuditEntry & { reason: string })[] };
    expect(entries.map((entry) => entry.reason).sort()).toEqual(['FORBIDDEN', 'VALIDATION_ERROR']);
  });

  it("records the actor's authority, the Service Unit of a unit role included", async () => {
    await seedAccount(env.DB, {
      userId: '0b9f6a2e-0000-4000-8000-0000000000b2',
      displayName: 'เจ้าหน้าที่หน่วย ทดสอบ',
      status: 'approved',
      issuer: 'test',
      subject: 'unit-staff-2',
      roles: [{ role: 'service_unit_staff', serviceUnitId: 'SU-SYN-01' }],
    });
    await search({ 'X-Test-Identity': 'test|unit-staff-2' });
    const response = await search(VIEWER, {
      filters: { actorId: '0b9f6a2e-0000-4000-8000-0000000000b2' },
    });
    const { entries } = (await response.json()) as {
      entries: { authorizationContext: unknown }[];
    };
    expect(entries[0]?.authorizationContext).toEqual({
      roles: [{ role: 'service_unit_staff', serviceUnitId: 'SU-SYN-01' }],
      permissionSets: [],
    });
  });

  it('shows an authorization context it cannot read as unreadable, not as an error', async () => {
    for (const [id, stored] of [
      [
        'e0000000-0000-4000-8000-000000000001',
        '{"roles":["system_administrator"],"permissionSets":[]}',
      ],
      ['e0000000-0000-4000-8000-000000000002', 'not json'],
    ]) {
      await env.DB.prepare(
        `INSERT INTO platform_audit_entry (audit_event_id, occurred_at, actor_type, actor_id, action,
           module_id, authorization_context, outcome, correlation_id)
         VALUES (?, '2026-03-01T00:00:00.000Z', 'user', 'old-actor', 'old.action', 'platform', ?, 'granted', 'c')`,
      )
        .bind(id, stored)
        .run();
    }
    const response = await search(VIEWER, { filters: { actorId: 'old-actor' } });
    expect(response.status).toBe(200);
    const { entries } = (await response.json()) as { entries: { authorizationContext: unknown }[] };
    expect(entries.map((entry) => entry.authorizationContext)).toEqual([null, null]);
  });

  it('refuses a search with an unknown filter', async () => {
    const response = await search(VIEWER, { filters: { nationalId: 'x' } });
    expect(response.status).toBe(400);
  });
});
