import { env } from 'cloudflare:workers';
import { beforeAll, describe, expect, it } from 'vitest';
import { moduleIdSchema } from '@shared/schemas/modules';
import { createApp, type AppDependencies } from './app';
import { MODULES } from './modules';
import { seedAccount } from './test/accounts';
import { exampleModule } from './test/example-module';
import { declaringVersion, recordedStatuses, tablePrefixOf } from './test/modules';

const BASE = 'https://caremap.test';
const STAFF = { 'X-Test-Identity': 'test|module-staff' };
const APPROVER = { 'X-Test-Identity': 'test|module-approver' };
const APPROVER_ID = '0b9f6a2e-0000-4000-8000-0000000000e2';
const AUDITOR = { 'X-Test-Identity': 'test|module-auditor' };

/** Each test registers its own copy of the example Module, so each starts Not Activated. */
const EXAMPLES = [
  'example',
  'example-b',
  'example-c',
  'example-e',
  'example-f',
  'example-g',
  'example-h',
  'example-i',
  'example-j',
  'example-k',
  'example-l',
  'example-m',
  'example-n',
  'example-o',
  'example-p',
  'example-q',
  'example-r',
  'example-s',
  'example-t',
  'example-u',
  'example-v',
  'example-w',
  'example-x',
  'example-y',
  'example-z',
  'example-aa',
  'example-ab',
].map((moduleId) => ({
  ...exampleModule,
  moduleId: moduleIdSchema.parse(moduleId),
  ownedTables: { prefix: tablePrefixOf(moduleId), tables: [] },
  permissions: { namespace: moduleId, actions: [] },
}));

/** The test composition root: the deployed modules plus the example Module, nothing else changed. */
const withExample = (dependencies: AppDependencies = {}) =>
  createApp({ modules: [...MODULES, ...EXAMPLES], ...dependencies });

/** The same composition root after a deploy in which one Module declares a new version. */
const declaring = (moduleId: string, version: string): AppDependencies => ({
  modules: [
    ...MODULES,
    ...EXAMPLES.map((manifest) =>
      manifest.moduleId === moduleId ? declaringVersion(manifest, version) : manifest,
    ),
  ],
});

function get(path: string, headers: Record<string, string>, dependencies: AppDependencies = {}) {
  return withExample(dependencies).request(`${BASE}${path}`, { headers }, env);
}

function changeStatus(
  headers: Record<string, string>,
  moduleId: string,
  body: Record<string, unknown>,
  dependencies: AppDependencies = {},
) {
  return withExample(dependencies).request(
    `${BASE}/api/module-activation/${moduleId}`,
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

/** One synthetic reference for each review that becoming Activated requires (ADR-0015). */
const reviews = {
  purposeAndLegalBasisReview: 'PLBR-SYN-001',
  securityReview: 'SECURITY-SYN-001',
  migrationVerification: 'MIGRATION-SYN-001',
};

/** A synthetic approval: the reviews it cites and the declaration version it was approved against. */
const activation = {
  status: 'activated',
  processingDeclarationVersion: 'example-1',
  reviewReferences: reviews,
  reason: 'ผ่านการทบทวนแล้ว (ข้อมูลสมมติ)',
};

/** A suspension: it stops the use of data, so it cites a reason and no review (ADR-0040). */
const suspension = {
  status: 'suspended',
  processingDeclarationVersion: 'example-1',
  reason: 'ระงับชั่วคราว (ข้อมูลสมมติ)',
};

function searchAudit(filters: Record<string, string>) {
  return withExample().request(
    `${BASE}/api/audit/search`,
    {
      method: 'POST',
      headers: {
        ...AUDITOR,
        Origin: BASE,
        'X-Care-Map-Request': '1',
        'content-type': 'application/json',
      },
      body: JSON.stringify({ filters }),
    },
    env,
  );
}

/** What the Audit Log holds about status changes to one Module. */
async function auditedChanges(moduleId: string): Promise<unknown[]> {
  const audit = await searchAudit({ targetReference: moduleId });
  return ((await audit.json()) as { entries: unknown[] }).entries;
}

/** The approver's status change to a Module, as the Audit Log records what became of it. */
const statusChange = (moduleId: string, outcome: 'granted' | 'refused') =>
  expect.objectContaining({
    actorId: APPROVER_ID,
    action: 'module.status.change',
    moduleId: 'platform',
    outcome,
    targetReference: moduleId,
  }) as unknown;

/** The Modules the shell is told are Activated. */
const activatedModules = async (dependencies: AppDependencies = {}) =>
  ((await (await get('/api/me', STAFF, dependencies)).json()) as { activatedModules: string[] })
    .activatedModules;

/** A Module's status history as the approver is shown it, oldest first. */
async function historyOf(moduleId: string, dependencies: AppDependencies = {}) {
  const list = await get('/api/module-activation', APPROVER, dependencies);
  const { modules } = (await list.json()) as {
    modules: { moduleId: string; history: unknown[] }[];
  };
  return modules.find((module) => module.moduleId === moduleId)?.history;
}

const errorCode = async (response: Response) =>
  ((await response.json()) as { error: { code: string } }).error.code;

beforeAll(async () => {
  await seedAccount(env.DB, {
    userId: '0b9f6a2e-0000-4000-8000-0000000000e1',
    displayName: 'เจ้าหน้าที่ โมดูล',
    status: 'approved',
    issuer: 'test',
    subject: 'module-staff',
  });
  await seedAccount(env.DB, {
    userId: APPROVER_ID,
    displayName: 'ผู้อนุมัติ โมดูล',
    status: 'approved',
    issuer: 'test',
    subject: 'module-approver',
    permissionSets: ['module_activation_approver'],
  });
  await seedAccount(env.DB, {
    userId: '0b9f6a2e-0000-4000-8000-0000000000e3',
    displayName: 'ผู้ตรวจสอบ โมดูล',
    status: 'approved',
    issuer: 'test',
    subject: 'module-auditor',
    permissionSets: ['audit_viewer'],
  });
});

describe('Module Activation Status', () => {
  it('refuses every path of a Module that is Not Activated (BEH-008)', async () => {
    const response = await get('/api/modules/example/notes', STAFF);
    expect(response.status).toBe(403);
    expect(await errorCode(response)).toBe('MODULE_NOT_ACTIVATED');
  });

  it('serves a Module once the approver has Activated it', async () => {
    const change = await changeStatus(APPROVER, 'example-b', activation);
    expect(change.status).toBe(200);

    const response = await get('/api/modules/example-b/notes', STAFF);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ notes: [] });
  });

  it('refuses a status change from anyone without the approver permission', async () => {
    const change = await changeStatus(STAFF, 'example-c', activation);
    expect(change.status).toBe(403);
    expect(await errorCode(change)).toBe('FORBIDDEN');

    const response = await get('/api/modules/example-c/notes', STAFF);
    expect(await errorCode(response)).toBe('MODULE_NOT_ACTIVATED');
  });

  it('refuses a change the lifecycle does not allow, such as Not Activated to Suspended', async () => {
    const change = await changeStatus(APPROVER, 'example-c', suspension);
    expect(change.status).toBe(409);
    expect(await errorCode(change)).toBe('TRANSITION_NOT_ALLOWED');
  });

  it('refuses a change to a Module that is not registered', async () => {
    const change = await changeStatus(APPROVER, 'not-registered', activation);
    expect(change.status).toBe(404);
    expect(await errorCode(change)).toBe('MODULE_NOT_FOUND');
  });

  it('refuses an approval tied to a Processing Declaration version the Module does not declare', async () => {
    const change = await changeStatus(APPROVER, 'example-c', {
      ...activation,
      processingDeclarationVersion: 'example-0',
    });
    expect(change.status).toBe(409);
    expect(await errorCode(change)).toBe('DECLARATION_VERSION_MISMATCH');

    const response = await get('/api/modules/example-c/notes', STAFF);
    expect(await errorCode(response)).toBe('MODULE_NOT_ACTIVATED');
  });

  it('stops serving a Suspended Module and serves it again once re-Activated (BEH-009)', async () => {
    expect((await changeStatus(APPROVER, 'example-e', activation)).status).toBe(200);
    expect((await changeStatus(APPROVER, 'example-e', suspension)).status).toBe(200);

    const suspended = await get('/api/modules/example-e/notes', STAFF);
    expect(suspended.status).toBe(403);
    expect(await errorCode(suspended)).toBe('MODULE_NOT_ACTIVATED');

    expect((await changeStatus(APPROVER, 'example-e', activation)).status).toBe(200);
    expect((await get('/api/modules/example-e/notes', STAFF)).status).toBe(200);
  });

  it('denies when the status cannot be told: unrecognised or unreadable (BEH-008)', async () => {
    const unrecognised = recordedStatuses(EXAMPLES, [['example-f', 'enabled']]);
    const unreadable = {
      read: async (): Promise<never> => {
        throw new Error('status store unavailable');
      },
    };
    for (const moduleStatuses of [unrecognised, unreadable]) {
      const response = await get('/api/modules/example-f/notes', STAFF, { moduleStatuses });
      expect(response.status).toBe(403);
      expect(await errorCode(response)).toBe('MODULE_STATUS_UNKNOWN');
    }
  });

  it('lists each Module with its status and its history of approved changes, each audited', async () => {
    expect((await changeStatus(APPROVER, 'example-g', activation)).status).toBe(200);

    const list = await get('/api/module-activation', APPROVER);
    expect(list.status).toBe(200);
    const { modules } = (await list.json()) as { modules: { moduleId: string }[] };
    expect(modules).toContainEqual({
      moduleId: 'registry',
      displayName: 'ทะเบียนกลุ่มเปราะบาง',
      status: 'not_activated',
      // What the approver approves, with what still awaits review marked as pending.
      processingDeclaration: {
        version: 'registry-draft-5',
        purpose: 'ระบุและติดตามดูแลกลุ่มเปราะบางในอำเภอ',
        legalBasis: { pending: 'OI-08, OI-09' },
        // Each kind of Person data the registry stores, in GLOSSARY's terms (#105).
        requiredData: [
          'ชื่อ-สกุล เพศ และวันเกิดหรืออายุที่บันทึก พร้อมวันที่ของอายุและผู้ให้ข้อมูลอายุ',
          'เอกสารระบุตัวตน: คำตอบเรื่องเลขประจำตัวประชาชน ขณะนี้เก็บเฉพาะเหตุที่ยังไม่มีเลข',
          'ที่อยู่และพิกัดของหลังคาเรือน และที่พักอาศัยหลัก',
          'การประเมิน ADL พร้อมชื่อผู้ประเมินและแหล่งข้อมูล ระดับภาวะพึ่งพิงที่ได้จากการประเมิน และการประเมินที่บันทึกผิดพลาดพร้อมเหตุผล (มีข้อมูลของบุคคลที่สาม)',
          'การอยู่ในกลุ่มเปราะบาง',
          'คำขอของโมดูลให้เริ่มการอยู่ในกลุ่มเปราะบางพร้อมผลการตัดสิน',
          'หน่วยบริการหลักที่รับผิดชอบ หรือยังไม่มีหน่วยรับผิดชอบ พร้อมเหตุผล',
          'หน่วยบริการร่วมดูแล',
          'คำขอโอนความรับผิดชอบพร้อมเหตุผล และผลของคำขอพร้อมเหตุผลหรือสาเหตุที่ยกเลิก',
          'สถานะการขึ้นทะเบียนพร้อมเหตุผล และเหตุผลชั่วคราวจากโมดูลอื่นให้อยู่ในทะเบียน',
          'สถานะการมีชีวิต พร้อมวันที่เสียชีวิต แหล่งข้อมูล และเหตุผลของการแก้ไข',
          'เครือข่ายผู้ดูแล: ชื่อและบทบาทของผู้ดูแล ผู้ดูแลหลัก ชื่อ อสม. และการไม่มีผู้ดูแล (มีข้อมูลของบุคคลที่สาม)',
          'การพึ่งพาอุปกรณ์ทางการแพทย์ และการไม่พึ่งพาอุปกรณ์',
          'เบอร์ติดต่อของบุคคลและของเครือข่ายผู้ดูแล (มีข้อมูลของบุคคลที่สาม)',
          'คู่ที่อาจซ้ำกัน และการตัดสินว่าไม่ใช่คนเดียวกันพร้อมเหตุผล',
          'รายการทบทวนคุณภาพข้อมูลและรายการทบทวนเหตุผลการขึ้นทะเบียน พร้อมผลการตัดสิน',
          'การทบทวน การอนุมัติ และบันทึกการกำจัดข้อมูล',
        ],
        recipients: ['โมดูลน้ำท่วม', 'โมดูลฝุ่น PM2.5'],
        retention: { pending: 'OI-12' },
      },
      awaitingReapproval: false,
      approvedVersion: null,
      history: [],
    });
    // Flood reads people through the registry, so it declares every field it reads (#116, #27).
    expect(modules).toContainEqual(
      expect.objectContaining({
        moduleId: 'flood',
        processingDeclaration: expect.objectContaining({
          version: 'flood-draft-3',
          // Everything an event list reads, coordinates included (#28).
          requiredData: [
            'ที่อยู่',
            'พิกัดบ้าน',
            'การพึ่งพาอุปกรณ์ทางการแพทย์',
            'กลุ่มเปราะบาง',
            'ระดับภาวะพึ่งพิง',
            'ชื่อและอายุ',
            'สถานะทะเบียนและสถานะการมีชีวิต',
            'หน่วยรับผิดชอบหลัก',
            'ผู้ดูแลและเบอร์ติดต่อ',
            'ข้อมูลที่รอทบทวนคุณภาพ',
          ],
          // Spec #2, Processing Declaration.
          recipients: ['เจ้าหน้าที่ตามสิทธิ์ของตน', 'ผู้ช่วยเหลือภายนอก ผ่านการส่งออกเพื่อส่งต่อภารกิจเท่านั้น'],
        }) as unknown,
      }),
    );
    // So does PM2.5, with everything an episode's follow-up list and its map read (#45, #46), and recording
    // Area-based Protection and tracing lent equipment among its purposes (#49, #50).
    expect(modules).toContainEqual(
      expect.objectContaining({
        moduleId: 'pm25',
        processingDeclaration: expect.objectContaining({
          version: 'pm25-draft-7',
          purpose: expect.stringMatching(
            /บันทึกมาตรการป้องกันระดับพื้นที่.*ติดตามอุปกรณ์ที่ให้หลังคาเรือน/,
          ) as unknown,
          requiredData: [
            'การพึ่งพาอุปกรณ์ทางการแพทย์',
            'สถานะทะเบียนและสถานะการมีชีวิต',
            'หน่วยรับผิดชอบหลัก',
            'ที่อยู่',
            'พิกัดบ้าน',
            'ชื่อและอายุ',
            'ระดับภาวะพึ่งพิง',
            'เบอร์ติดต่อของคนที่ติดตาม',
            'ผู้ดูแลและเบอร์ติดต่อ',
            'ข้อมูลที่รอทบทวนคุณภาพ',
          ],
        }) as unknown,
      }),
    );
    expect(modules.find((module) => module.moduleId === 'example-g')).toEqual({
      moduleId: 'example-g',
      displayName: 'โมดูลตัวอย่าง',
      status: 'activated',
      processingDeclaration: expect.objectContaining({ version: 'example-1' }),
      awaitingReapproval: false,
      approvedVersion: 'example-1',
      history: [
        {
          fromStatus: 'not_activated',
          toStatus: 'activated',
          processingDeclarationVersion: 'example-1',
          reviewReferences: reviews,
          reason: 'ผ่านการทบทวนแล้ว (ข้อมูลสมมติ)',
          approvedBy: { userId: APPROVER_ID, displayName: 'ผู้อนุมัติ โมดูล' },
          changedAt: expect.any(String),
        },
      ],
    });

    expect(await auditedChanges('example-g')).toEqual([statusChange('example-g', 'granted')]);
  });

  it('refuses the list to anyone without the approver permission, and records the refusal', async () => {
    const list = await get('/api/module-activation', STAFF);
    expect(list.status).toBe(403);
    expect(await errorCode(list)).toBe('FORBIDDEN');

    const { entries } = (await (await searchAudit({ action: 'module.list' })).json()) as {
      entries: unknown[];
    };
    expect(entries).toEqual([
      expect.objectContaining({
        actorId: '0b9f6a2e-0000-4000-8000-0000000000e1',
        moduleId: 'platform',
        outcome: 'refused',
      }),
    ]);
  });

  it('lets only one of two simultaneous changes from the same status land', async () => {
    const responses = await Promise.all([
      changeStatus(APPROVER, 'example-h', activation),
      changeStatus(APPROVER, 'example-h', activation),
    ]);
    expect(responses.map((response) => response.status).sort()).toEqual([200, 409]);

    expect(await historyOf('example-h')).toHaveLength(1);
  });

  it('tells the shell which Modules are Activated, so the others contribute nothing', async () => {
    const activated = async (dependencies: AppDependencies = {}) =>
      ((await (await get('/api/me', STAFF, dependencies)).json()) as { activatedModules: string[] })
        .activatedModules;
    expect(await activated()).not.toContain('example-i');

    expect((await changeStatus(APPROVER, 'example-i', activation)).status).toBe(200);
    expect(await activated()).toContain('example-i');

    const unrecognised = recordedStatuses(EXAMPLES, [['example-i', 'enabled']]);
    expect(await activated({ moduleStatuses: unrecognised })).toEqual([]);
  });

  // Last in this file: it changes the registry itself, which the listing above reads as Not Activated.
  it('approves the registry only under the declaration it makes now, and records the refusal (#105)', async () => {
    const replaced = await changeStatus(APPROVER, 'registry', {
      ...activation,
      processingDeclarationVersion: 'registry-draft-4',
    });
    expect(replaced.status).toBe(409);
    expect(await errorCode(replaced)).toBe('DECLARATION_VERSION_MISMATCH');
    expect(await auditedChanges('registry')).toEqual([statusChange('registry', 'refused')]);

    const declared = await changeStatus(APPROVER, 'registry', {
      ...activation,
      processingDeclarationVersion: 'registry-draft-5',
    });
    expect(declared.status).toBe(200);

    const list = await get('/api/module-activation', APPROVER);
    const { modules } = (await list.json()) as {
      modules: { moduleId: string; status: string; history: unknown[] }[];
    };
    const registry = modules.find((module) => module.moduleId === 'registry');
    expect(registry?.status).toBe('activated');
    expect(registry?.history).toEqual([
      expect.objectContaining({
        toStatus: 'activated',
        processingDeclarationVersion: 'registry-draft-5',
      }),
    ]);
    expect(await auditedChanges('registry')).toContainEqual(statusChange('registry', 'granted'));
  });
});

describe('a Module Awaiting Re-approval (ADR-0040, BEH-072)', () => {
  it('refuses every path of a Module Activated under another version than it declares, and records it', async () => {
    expect((await changeStatus(APPROVER, 'example-j', activation)).status).toBe(200);
    expect((await get('/api/modules/example-j/notes', STAFF)).status).toBe(200);

    const response = await get(
      '/api/modules/example-j/notes',
      STAFF,
      declaring('example-j', 'example-2'),
    );
    expect(response.status).toBe(403);
    expect(await errorCode(response)).toBe('MODULE_AWAITING_REAPPROVAL');

    const audit = await searchAudit({ moduleId: 'example-j', action: 'module.request' });
    expect(((await audit.json()) as { entries: unknown[] }).entries).toEqual([
      expect.objectContaining({
        actorId: '0b9f6a2e-0000-4000-8000-0000000000e1',
        outcome: 'refused',
        reason: 'MODULE_AWAITING_REAPPROVAL',
      }),
    ]);
  });

  // Characterization: the shell reads the same standing as the gate.
  it('is left out of the Activated Modules the shell is told of', async () => {
    expect((await changeStatus(APPROVER, 'example-k', activation)).status).toBe(200);
    expect(await activatedModules()).toContain('example-k');

    expect(await activatedModules(declaring('example-k', 'example-2'))).not.toContain('example-k');
  });

  it('is served again once the approver approves the version it declares, as Activated to Activated', async () => {
    expect((await changeStatus(APPROVER, 'example-l', activation)).status).toBe(200);
    const redeployed = declaring('example-l', 'example-2');
    const reapproval = {
      ...activation,
      processingDeclarationVersion: 'example-2',
      reviewReferences: {
        purposeAndLegalBasisReview: 'PLBR-SYN-002',
        securityReview: 'SECURITY-SYN-002',
        migrationVerification: 'MIGRATION-SYN-002',
      },
      reason: 'ทบทวนคำประกาศฉบับใหม่แล้ว (ข้อมูลสมมติ)',
    };

    const change = await changeStatus(APPROVER, 'example-l', reapproval, redeployed);
    expect(change.status).toBe(200);
    expect(await change.json()).toEqual({ moduleId: 'example-l', status: 'activated' });

    expect((await get('/api/modules/example-l/notes', STAFF, redeployed)).status).toBe(200);
    expect(await historyOf('example-l', redeployed)).toEqual([
      expect.objectContaining({
        fromStatus: 'not_activated',
        toStatus: 'activated',
        processingDeclarationVersion: 'example-1',
      }),
      expect.objectContaining({
        fromStatus: 'activated',
        toStatus: 'activated',
        processingDeclarationVersion: 'example-2',
        reviewReferences: reapproval.reviewReferences,
        reason: 'ทบทวนคำประกาศฉบับใหม่แล้ว (ข้อมูลสมมติ)',
      }),
    ]);
    expect(await auditedChanges('example-l')).toEqual([
      statusChange('example-l', 'granted'),
      statusChange('example-l', 'granted'),
    ]);
  });

  it('refuses Activated to Activated under the version already approved, and records the refusal', async () => {
    expect((await changeStatus(APPROVER, 'example-m', activation)).status).toBe(200);

    const again = await changeStatus(APPROVER, 'example-m', activation);
    expect(again.status).toBe(409);
    expect(await errorCode(again)).toBe('TRANSITION_NOT_ALLOWED');

    expect(await historyOf('example-m')).toHaveLength(1);
    expect(await auditedChanges('example-m')).toEqual([
      statusChange('example-m', 'refused'),
      statusChange('example-m', 'granted'),
    ]);
  });

  it('denies when the version an Activated Module was approved on cannot be told (BEH-008)', async () => {
    const moduleId = moduleIdSchema.parse('example-n');
    for (const processingDeclarationVersion of [undefined, null, '', 7]) {
      const moduleStatuses = {
        read: async () =>
          new Map([[moduleId, { status: 'activated', processingDeclarationVersion }]]),
      };

      const response = await get('/api/modules/example-n/notes', STAFF, { moduleStatuses });
      expect(response.status).toBe(403);
      expect(await errorCode(response)).toBe('MODULE_STATUS_UNKNOWN');
      expect(await activatedModules({ moduleStatuses })).toEqual([]);
    }
  });

  it('is shown to the approver as Awaiting Re-approval, with the version last approved', async () => {
    expect((await changeStatus(APPROVER, 'example-o', activation)).status).toBe(200);

    const list = await get('/api/module-activation', APPROVER, declaring('example-o', 'example-2'));
    const { modules } = (await list.json()) as { modules: { moduleId: string }[] };
    expect(modules.find((module) => module.moduleId === 'example-o')).toMatchObject({
      status: 'activated',
      processingDeclaration: { version: 'example-2' },
      awaitingReapproval: true,
      approvedVersion: 'example-1',
    });
  });
});

describe('the reviews a change of status cites (ADR-0040, BEH-072)', () => {
  it('activates a Module on one reference for each review, and keeps each with its kind', async () => {
    const change = await changeStatus(APPROVER, 'example-q', activation);
    expect(change.status).toBe(200);
    expect((await changeStatus(APPROVER, 'example-q', suspension)).status).toBe(200);

    expect(await historyOf('example-q')).toEqual([
      expect.objectContaining({
        toStatus: 'activated',
        reviewReferences: {
          purposeAndLegalBasisReview: 'PLBR-SYN-001',
          securityReview: 'SECURITY-SYN-001',
          migrationVerification: 'MIGRATION-SYN-001',
        },
      }),
      // A suspension cited none.
      expect.objectContaining({ toStatus: 'suspended', reviewReferences: null }),
    ]);
  });

  it('suspends a Module on a reason alone', async () => {
    expect((await changeStatus(APPROVER, 'example-p', activation)).status).toBe(200);

    const change = await changeStatus(APPROVER, 'example-p', suspension);
    expect(change.status).toBe(200);
    expect(await change.json()).toEqual({ moduleId: 'example-p', status: 'suspended' });
    expect(await errorCode(await get('/api/modules/example-p/notes', STAFF))).toBe(
      'MODULE_NOT_ACTIVATED',
    );
  });

  it.each([
    ['suspended', 'example-r', []],
    ['retired', 'example-s', [suspension]],
  ])(
    'refuses a change to %s that cites review references, and records the refusal',
    async (status, moduleId, before) => {
      for (const change of [activation, ...before]) {
        expect((await changeStatus(APPROVER, moduleId, change)).status).toBe(200);
      }

      const change = await changeStatus(APPROVER, moduleId, {
        ...suspension,
        status,
        reviewReferences: reviews,
      });
      expect(change.status).toBe(400);
      expect(await errorCode(change)).toBe('VALIDATION_ERROR');

      expect(await historyOf(moduleId)).toHaveLength(1 + before.length);
      // One refusal beside the changes that were granted, whatever order the log gives them in.
      const audited = await auditedChanges(moduleId);
      expect(audited).toHaveLength(2 + before.length);
      expect(
        audited.filter((entry) => (entry as { outcome: string }).outcome === 'refused'),
      ).toEqual([statusChange(moduleId, 'refused')]);
    },
  );

  it.each([
    ['no review at all', 'example-t', undefined],
    ['a kind ADR-0015 does not name', 'example-u', { ...reviews, approval: 'APPROVAL-SYN-001' }],
    // Characterization: nothing but the three references was ever read from these.
    ['a list that names no kind', 'example-v', Object.values(reviews)],
    ['no migration verification', 'example-w', { ...reviews, migrationVerification: undefined }],
    ['a blank security review', 'example-x', { ...reviews, securityReview: '   ' }],
    ['a reference of 101 characters', 'example-y', { ...reviews, securityReview: 'X'.repeat(101) }],
  ])(
    'refuses an activation citing %s, records the refusal and saves nothing',
    async (_what, moduleId, reviewReferences) => {
      const change = await changeStatus(APPROVER, moduleId, { ...activation, reviewReferences });
      expect(change.status).toBe(400);
      expect(await errorCode(change)).toBe('VALIDATION_ERROR');

      expect(await historyOf(moduleId)).toEqual([]);
      expect(await auditedChanges(moduleId)).toEqual([statusChange(moduleId, 'refused')]);
      expect(await errorCode(await get(`/api/modules/${moduleId}/notes`, STAFF))).toBe(
        'MODULE_NOT_ACTIVATED',
      );
    },
  );

  // Characterization: the request is read before the Module's status, so the three reviews are
  // asked the same of every way of becoming Activated.
  it('refuses a reactivation, and the approval of a new version, that leaves a review out', async () => {
    const lacking = { ...reviews, migrationVerification: undefined };

    expect((await changeStatus(APPROVER, 'example-z', activation)).status).toBe(200);
    expect((await changeStatus(APPROVER, 'example-z', suspension)).status).toBe(200);
    const again = await changeStatus(APPROVER, 'example-z', {
      ...activation,
      reviewReferences: lacking,
    });
    expect(again.status).toBe(400);
    expect(await errorCode(again)).toBe('VALIDATION_ERROR');
    expect(await historyOf('example-z')).toHaveLength(2);
    expect(await errorCode(await get('/api/modules/example-z/notes', STAFF))).toBe(
      'MODULE_NOT_ACTIVATED',
    );

    expect((await changeStatus(APPROVER, 'example-aa', activation)).status).toBe(200);
    const redeployed = declaring('example-aa', 'example-2');
    const newVersion = await changeStatus(
      APPROVER,
      'example-aa',
      { ...activation, processingDeclarationVersion: 'example-2', reviewReferences: lacking },
      redeployed,
    );
    expect(newVersion.status).toBe(400);
    expect(await errorCode(newVersion)).toBe('VALIDATION_ERROR');
    expect(await historyOf('example-aa', redeployed)).toHaveLength(1);
    expect(await errorCode(await get('/api/modules/example-aa/notes', STAFF, redeployed))).toBe(
      'MODULE_AWAITING_REAPPROVAL',
    );
  });

  // Characterization of migration 0037: a row from before it has a list and no kind.
  it('reads an activation recorded before the reviews were named as citing none by kind', async () => {
    await env.DB.prepare(
      `INSERT INTO platform_module_status_change (module_id, sequence, from_status, to_status,
         processing_declaration_version, review_references, reason, approved_by, changed_at)
       VALUES ('example-ab', 1, 'not_activated', 'activated', 'example-1',
         '["REVIEW-SYN-EARLIER-001"]', 'เปิดใช้ก่อนแยกผลทบทวน (ข้อมูลสมมติ)', ?,
         '2026-12-09T00:00:00.000Z')`,
    )
      .bind(APPROVER_ID)
      .run();

    expect(await historyOf('example-ab')).toEqual([
      expect.objectContaining({ toStatus: 'activated', reviewReferences: null }),
    ]);
    // It stands as the approval it was: the Module is served.
    expect((await get('/api/modules/example-ab/notes', STAFF)).status).toBe(200);
  });
});
