import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '@/App';
import { timeText } from '@/features/accounts/labels';

const APPROVER_ME = {
  user: { userId: 'u-approver', displayName: 'ผู้อนุมัติ สมมุติ' },
  roles: [{ role: 'district_health_office_staff' }],
  permissionSets: ['module_activation_approver'],
  syntheticDataLabel: true,
  activatedModules: [],
};

const REGISTRY = {
  moduleId: 'registry',
  displayName: 'ทะเบียนกลุ่มเปราะบาง',
  status: 'not_activated',
  processingDeclaration: {
    version: 'registry-draft-5',
    purpose: 'ระบุและติดตามดูแลกลุ่มเปราะบางในอำเภอ',
    legalBasis: { pending: 'OI-08, OI-09' },
    // Two of the kinds of Person data it lists (#105).
    requiredData: ['การอยู่ในกลุ่มเปราะบาง', 'หน่วยบริการร่วมดูแล'],
    recipients: ['โมดูลน้ำท่วม', 'โมดูลฝุ่น PM2.5'],
    retention: { pending: 'OI-12' },
  },
  history: [],
};

/** A synthetic Module whose declaration names no data and no recipient yet. */
const NAMES_NO_DATA = {
  moduleId: 'example-no-data',
  displayName: 'โมดูลตัวอย่างที่ยังไม่ระบุข้อมูล',
  status: 'not_activated',
  processingDeclaration: {
    version: 'example-no-data-1',
    purpose: 'ทดสอบคำประกาศที่ยังไม่ครบ',
    legalBasis: 'ใช้ข้อมูลสมมติเท่านั้น',
    requiredData: [],
    recipients: [],
    retention: 'ไม่เก็บข้อมูล',
  },
  history: [],
};

const EXAMPLE = {
  moduleId: 'example',
  displayName: 'โมดูลตัวอย่าง',
  status: 'suspended',
  processingDeclaration: {
    version: 'example-1',
    purpose: 'ทดสอบการเพิ่มโมดูล',
    legalBasis: 'ใช้ข้อมูลสมมติเท่านั้น',
    requiredData: ['ชื่อสมมติ'],
    recipients: ['เจ้าหน้าที่ สสอ.'],
    retention: 'ไม่เก็บข้อมูล',
  },
  history: [
    {
      fromStatus: 'not_activated',
      toStatus: 'activated',
      processingDeclarationVersion: 'example-1',
      reviewReferences: {
        purposeAndLegalBasisReview: 'PLBR-SYN-001',
        securityReview: 'SECURITY-SYN-001',
        migrationVerification: 'MIGRATION-SYN-001',
      },
      reason: 'ผ่านการทบทวนแล้ว',
      approvedBy: { userId: 'u-approver', displayName: 'ผู้อนุมัติ สมมุติ' },
      changedAt: '2026-12-09T02:15:00.000Z',
    },
    {
      fromStatus: 'activated',
      toStatus: 'suspended',
      processingDeclarationVersion: 'example-1',
      // A suspension cites no review (ADR-0040).
      reviewReferences: null,
      reason: 'ระงับระหว่างตรวจสอบ',
      approvedBy: { userId: 'u-approver', displayName: 'ผู้อนุมัติ สมมุติ' },
      changedAt: '2026-12-10T03:00:00.000Z',
    },
  ],
};

/** A synthetic Module Activated under one version that now declares the next (ADR-0040). */
const AWAITING = {
  moduleId: 'example-redeclared',
  displayName: 'โมดูลตัวอย่างที่เปลี่ยนคำประกาศ',
  status: 'activated',
  awaitingReapproval: true,
  approvedVersion: 'example-1',
  processingDeclaration: { ...EXAMPLE.processingDeclaration, version: 'example-2' },
  history: [EXAMPLE.history[0]],
};

type Handler = (request: {
  method: string;
  path: string;
  body: unknown;
}) => Response | Promise<Response>;

function serve(me: unknown, onModules: Handler) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const href = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const url = new URL(href, 'https://caremap.test');
    if (url.pathname === '/api/me') return Response.json(me);
    if (url.pathname.startsWith('/api/module-activation')) {
      const method = input instanceof Request ? input.method : (init?.method ?? 'GET');
      const text = input instanceof Request ? await input.clone().text() : init?.body;
      const body: unknown = text ? JSON.parse(String(text)) : undefined;
      return onModules({ method, path: url.pathname, body });
    }
    return Response.json({ error: { code: 'NOT_FOUND', message: 'x' } }, { status: 404 });
  });
}

function renderAt(path: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

/** The three reviews becoming Activated cites, as the form labels them (ADR-0040). */
const REVIEW_LABELS = [
  'ผลทบทวนวัตถุประสงค์และฐานทางกฎหมาย',
  'ผลทบทวนความปลอดภัย',
  'ผลตรวจการย้ายข้อมูล',
] as const;

/** Synthetic references for one approval, in the order of the labels above. */
const references = (number: string) =>
  [`PLBR-SYN-${number}`, `SECURITY-SYN-${number}`, `MIGRATION-SYN-${number}`] as const;

/** Types one synthetic reference into each of the three fields. */
async function citeReviews(form: HTMLElement, number = '001') {
  for (const [index, label] of REVIEW_LABELS.entries()) {
    await userEvent.type(within(form).getByLabelText(label), references(number)[index]!);
  }
}

describe('the Modules administration screen', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });
  it('is named in the browser tab as in its heading', async () => {
    serve(APPROVER_ME, () => Response.json({ modules: [REGISTRY] }));
    renderAt('/modules');

    await screen.findByRole('heading', { name: 'การเปิดใช้โมดูล' });
    expect(document.title).toBe('การเปิดใช้โมดูล · Care Map');
  });

  it('is offered only to the module activation approver', async () => {
    serve({ ...APPROVER_ME, permissionSets: [] }, () => Response.json({ modules: [] }));
    const { unmount } = renderAt('/');
    await screen.findByText('ผู้อนุมัติ สมมุติ');
    expect(screen.queryByRole('link', { name: 'การเปิดใช้โมดูล' })).not.toBeInTheDocument();
    unmount();
    vi.restoreAllMocks();

    serve(APPROVER_ME, () => Response.json({ modules: [] }));
    renderAt('/');
    expect(await screen.findByRole('link', { name: 'การเปิดใช้โมดูล' })).toHaveAttribute(
      'href',
      '/modules',
    );
  });

  it('shows each Module with its status in words and its history', async () => {
    serve(APPROVER_ME, () => Response.json({ modules: [REGISTRY, EXAMPLE] }));
    renderAt('/modules');

    const registry = await screen.findByRole('region', { name: 'ทะเบียนกลุ่มเปราะบาง' });
    expect(within(registry).getByText('ยังไม่เปิดใช้')).toBeInTheDocument();
    expect(within(registry).getByText('ยังไม่มีการเปลี่ยนสถานะ')).toBeInTheDocument();

    const example = screen.getByRole('region', { name: 'โมดูลตัวอย่าง' });
    expect(within(example).getAllByText('ระงับชั่วคราว')[0]).toBeInTheDocument();
    const history = within(example).getAllByRole('listitem');
    expect(history).toHaveLength(2);
  });

  it('dates the current status, and lists the newest change first with its evidence and reason', async () => {
    serve(APPROVER_ME, () => Response.json({ modules: [EXAMPLE] }));
    renderAt('/modules');

    const example = await screen.findByRole('region', { name: 'โมดูลตัวอย่าง' });
    expect(within(example).getByText(/^ตั้งแต่ .+ · ผู้อนุมัติ สมมุติ$/)).toBeInTheDocument();

    const [newest, oldest] = within(example).getAllByRole('listitem');
    expect(newest).toHaveTextContent('เหตุผล: ระงับระหว่างตรวจสอบ');
    // The suspension cited no review, so it lists none and says nothing is missing.
    expect(newest).not.toHaveTextContent('หลักฐานการอนุมัติ');
    // Each review the activation cited, under the name of its kind, in ADR-0015's order.
    const cited = within(within(oldest!).getByRole('group', { name: 'หลักฐานการอนุมัติ' }));
    expect(cited.getAllByRole('term').map((term) => term.textContent)).toEqual([...REVIEW_LABELS]);
    expect(cited.getAllByRole('definition').map((reference) => reference.textContent)).toEqual([
      'PLBR-SYN-001',
      'SECURITY-SYN-001',
      'MIGRATION-SYN-001',
    ]);
    // An identifier, read whole: a browser's translation leaves it alone.
    for (const reference of cited.getAllByRole('definition')) {
      expect(reference).toHaveAttribute('translate', 'no');
    }
  });

  it('says that an activation recorded before reviews were named cites none by kind', async () => {
    const before = {
      ...EXAMPLE,
      status: 'activated',
      history: [{ ...EXAMPLE.history[0], reviewReferences: null }],
    };
    serve(APPROVER_ME, () => Response.json({ modules: [before] }));
    renderAt('/modules');

    const example = await screen.findByRole('region', { name: 'โมดูลตัวอย่าง' });
    const [activation] = within(example).getAllByRole('listitem');
    // It says why none is named, so it is not read as something the approver left out.
    expect(activation).toHaveTextContent('หลักฐานการอนุมัติ: บันทึกก่อนเริ่มแยกตามผลทบทวน');
    expect(within(activation!).queryByRole('term')).not.toBeInTheDocument();
  });

  it('shows the Processing Declaration being approved, never passing a gap off as settled', async () => {
    serve(APPROVER_ME, () => Response.json({ modules: [REGISTRY, EXAMPLE, NAMES_NO_DATA] }));
    renderAt('/modules');

    const registry = await screen.findByRole('region', { name: 'ทะเบียนกลุ่มเปราะบาง' });
    // The declaration is the list that its heading stands on.
    const declaration = within(registry).getByRole('heading', {
      name: 'คำประกาศการประมวลผล ฉบับ registry-draft-5',
    }).nextElementSibling as HTMLElement;
    expect(within(declaration).getByText('ระบุและติดตามดูแลกลุ่มเปราะบางในอำเภอ')).toBeInTheDocument();
    expect(within(declaration).getAllByText('รอการทบทวน')).toHaveLength(2);
    expect(within(declaration).getByText(/OI-08, OI-09/)).toBeInTheDocument();
    // Each kind of data on a line of its own, numbered and counted, so each can be checked (#105).
    const entriesUnder = (label: string) =>
      within(within(declaration).getByText(label).nextElementSibling as HTMLElement)
        .getAllByRole('listitem')
        .map((entry) => entry.textContent);
    expect(entriesUnder('ข้อมูลที่ใช้ (2 รายการ)')).toEqual(['การอยู่ในกลุ่มเปราะบาง', 'หน่วยบริการร่วมดูแล']);
    expect(entriesUnder('ผู้รับข้อมูล (2 รายการ)')).toEqual(['โมดูลน้ำท่วม', 'โมดูลฝุ่น PM2.5']);
    expect(within(declaration).queryByText('ยังไม่ได้ระบุ')).not.toBeInTheDocument();

    const namesNoData = screen.getByRole('region', { name: 'โมดูลตัวอย่างที่ยังไม่ระบุข้อมูล' });
    expect(within(namesNoData).getAllByText('ยังไม่ได้ระบุ')).toHaveLength(2);

    const example = screen.getByRole('region', { name: 'โมดูลตัวอย่าง' });
    expect(within(example).getByText('ชื่อสมมติ')).toBeInTheDocument();
    expect(within(example).queryByText('รอการทบทวน')).not.toBeInTheDocument();
  });

  it('names the Processing Declaration in a heading, announced once', async () => {
    serve(APPROVER_ME, () => Response.json({ modules: [REGISTRY] }));
    renderAt('/modules');

    const registry = await screen.findByRole('region', { name: 'ทะเบียนกลุ่มเปราะบาง' });
    const name = 'คำประกาศการประมวลผล ฉบับ registry-draft-5';
    expect(within(registry).getAllByRole('heading', { name })).toHaveLength(1);
    // Nothing is named by the heading inside it: a screen reader would say the name twice.
    expect(within(registry).queryByRole('group', { name })).not.toBeInTheDocument();
  });

  it('says what a change will do before it is made, and what evidence to cite', async () => {
    serve(APPROVER_ME, () => Response.json({ modules: [REGISTRY, EXAMPLE] }));
    renderAt('/modules');

    const registry = await screen.findByRole('region', { name: 'ทะเบียนกลุ่มเปราะบาง' });
    const form = within(registry).getByRole('form', { name: 'เปลี่ยนสถานะ' });
    expect(form).toHaveTextContent('ยังไม่เปิดใช้ → เปิดใช้แล้ว ตามคำประกาศฉบับ registry-draft-5');
    expect(form).toHaveTextContent('โมดูลจะเริ่มทำงานและใช้ข้อมูลตามคำประกาศฉบับนี้');
    // One field for each review, each saying that only a document's number goes there.
    const evidence = within(form).getByRole('group', { name: 'หลักฐานการอนุมัติ' });
    expect(within(evidence).getAllByRole('textbox')).toHaveLength(3);
    for (const label of REVIEW_LABELS) {
      const field = within(evidence).getByLabelText(label);
      expect(field).toHaveAccessibleDescription(
        'ใส่เลขที่หรือรหัสอ้างอิงของเอกสารเท่านั้น ห้ามใส่ชื่อหรือข้อมูลส่วนบุคคล',
      );
      // A code, not prose: the browser neither corrects it, capitalises it nor translates it.
      expect(field).toHaveAttribute('spellcheck', 'false');
      expect(field).toHaveAttribute('autocapitalize', 'off');
      expect(field).toHaveAttribute('autocorrect', 'off');
      expect(field).toHaveAttribute('translate', 'no');
    }
    // Nothing was approved before, so there is no earlier reference to cite again.
    expect(evidence).not.toHaveTextContent('อ้างซ้ำได้');

    const example = screen.getByRole('region', { name: 'โมดูลตัวอย่าง' });
    expect(within(example).getByRole('form', { name: 'เปลี่ยนสถานะ' })).toHaveTextContent(
      'ระงับชั่วคราว → เปิดใช้แล้ว',
    );
  });

  it.each([
    ['only spaces', [1], 'ผลทบทวนความปลอดภัย'],
    // Of two left blank, the keyboard goes to the first, and each says what it lacks.
    ['only spaces', [2, 0], 'ผลทบทวนวัตถุประสงค์และฐานทางกฎหมาย'],
    // Critique F1: an empty field is told the same way, not by the browser's own message.
    ['nothing', [2], 'ผลตรวจการย้ายข้อมูล'],
    ['nothing', [0, 1, 2], 'ผลทบทวนวัตถุประสงค์และฐานทางกฎหมาย'],
  ])(
    'points at each review holding %s before sending anything (%#)',
    async (holding, blank, focused) => {
      const posted: unknown[] = [];
      serve(APPROVER_ME, ({ method, body }) => {
        if (method === 'POST') posted.push(body);
        return Response.json({ modules: [REGISTRY] });
      });
      renderAt('/modules');

      const registry = await screen.findByRole('region', { name: 'ทะเบียนกลุ่มเปราะบาง' });
      for (const [index, label] of REVIEW_LABELS.entries()) {
        const field = within(registry).getByLabelText(label);
        if (!blank.includes(index)) await userEvent.type(field, references('001')[index]!);
        else if (holding === 'only spaces') await userEvent.type(field, '   ');
      }
      await userEvent.type(within(registry).getByLabelText('เหตุผล'), 'ผ่านการทบทวน');
      await userEvent.click(within(registry).getByRole('button', { name: 'เปิดใช้โมดูลนี้' }));

      for (const [index, label] of REVIEW_LABELS.entries()) {
        const field = within(registry).getByLabelText(label);
        if (!blank.includes(index)) expect(field).not.toHaveAttribute('aria-invalid');
        if (blank.includes(index)) {
          expect(field).toHaveAttribute('aria-invalid', 'true');
          // The problem is said first, then the hint; it does not repeat the field's label.
          expect(field).toHaveAccessibleDescription(/^ใส่เลขที่หรือรหัสอ้างอิงของเอกสาร ใส่เลขที่/);
        }
      }
      expect(within(registry).getByLabelText(focused)).toHaveFocus();
      expect(posted).toEqual([]);
    },
  );

  // Critique F2: a blank reason was sent, and came back as a failure that named no field.
  it.each([
    ['nothing', ''],
    ['only spaces', '   '],
  ])('points at a reason holding %s, on a suspension as on an activation', async (_what, typed) => {
    const posted: unknown[] = [];
    const activated = { ...EXAMPLE, status: 'activated', history: [EXAMPLE.history[0]] };
    serve(APPROVER_ME, ({ method, body }) => {
      if (method === 'POST') posted.push(body);
      return Response.json({ modules: [REGISTRY, activated] });
    });
    renderAt('/modules');

    // A suspension asks for the reason alone, so this is all it can get wrong.
    const example = await screen.findByRole('region', { name: 'โมดูลตัวอย่าง' });
    const suspending = within(example).getByLabelText('เหตุผล');
    if (typed) await userEvent.type(suspending, typed);
    await userEvent.click(within(example).getByRole('button', { name: 'ระงับชั่วคราว' }));
    expect(suspending).toHaveAttribute('aria-invalid', 'true');
    expect(suspending).toHaveAccessibleDescription('ใส่เหตุผล');
    expect(suspending).toHaveFocus();

    // An activation with its reviews cited is stopped at the reason.
    const registry = screen.getByRole('region', { name: 'ทะเบียนกลุ่มเปราะบาง' });
    await citeReviews(registry);
    const activating = within(registry).getByLabelText('เหตุผล');
    if (typed) await userEvent.type(activating, typed);
    await userEvent.click(within(registry).getByRole('button', { name: 'เปิดใช้โมดูลนี้' }));
    expect(activating).toHaveAccessibleDescription('ใส่เหตุผล');
    expect(activating).toHaveFocus();

    // With a review blank too, the keyboard goes to the review, which comes first.
    const securityReview = within(registry).getByLabelText('ผลทบทวนความปลอดภัย');
    await userEvent.clear(securityReview);
    await userEvent.click(within(registry).getByRole('button', { name: 'เปิดใช้โมดูลนี้' }));
    expect(securityReview).toHaveFocus();
    expect(activating).toHaveAttribute('aria-invalid', 'true');

    expect(posted).toEqual([]);
  });

  // Critique F3: a corrected field stayed marked, and announced, as wrong until the next try.
  it('lets go of a problem as soon as its field is corrected, and keeps the others', async () => {
    serve(APPROVER_ME, () => Response.json({ modules: [REGISTRY] }));
    renderAt('/modules');
    const registry = await screen.findByRole('region', { name: 'ทะเบียนกลุ่มเปราะบาง' });
    await userEvent.click(within(registry).getByRole('button', { name: 'เปิดใช้โมดูลนี้' }));
    const securityReview = within(registry).getByLabelText('ผลทบทวนความปลอดภัย');
    const reason = within(registry).getByLabelText('เหตุผล');
    expect(securityReview).toHaveAttribute('aria-invalid', 'true');
    expect(reason).toHaveAttribute('aria-invalid', 'true');

    await userEvent.type(securityReview, 'S');

    expect(securityReview).not.toHaveAttribute('aria-invalid');
    expect(securityReview).not.toHaveAccessibleDescription(/^ใส่เลขที่หรือรหัสอ้างอิงของเอกสาร ใส่/);
    expect(within(registry).getByLabelText('ผลตรวจการย้ายข้อมูล')).toHaveAttribute(
      'aria-invalid',
      'true',
    );

    await userEvent.type(reason, 'ผ');

    expect(reason).not.toHaveAttribute('aria-invalid');
    expect(reason).not.toHaveAccessibleDescription();
  });

  // Critique F4: a reference past the limit was cut without a word, in a record kept for good.
  it('says that a reference is too long, and keeps all of what was typed', async () => {
    const posted: unknown[] = [];
    serve(APPROVER_ME, ({ method, body }) => {
      if (method === 'POST') posted.push(body);
      return Response.json({ modules: [REGISTRY] });
    });
    renderAt('/modules');
    const registry = await screen.findByRole('region', { name: 'ทะเบียนกลุ่มเปราะบาง' });
    await citeReviews(registry);
    const migration = within(registry).getByLabelText('ผลตรวจการย้ายข้อมูล');
    await userEvent.clear(migration);
    await userEvent.type(migration, 'M'.repeat(101));
    await userEvent.type(within(registry).getByLabelText('เหตุผล'), 'ผ่านการทบทวน');
    await userEvent.click(within(registry).getByRole('button', { name: 'เปิดใช้โมดูลนี้' }));

    expect(migration).toHaveValue('M'.repeat(101));
    expect(migration).toHaveAccessibleDescription(/^ยาวเกิน 100 ตัวอักษร /);
    expect(migration).toHaveFocus();
    expect(posted).toEqual([]);
  });

  it('names who approved each change, not their User ID', async () => {
    serve(APPROVER_ME, () => Response.json({ modules: [EXAMPLE] }));
    renderAt('/modules');

    const example = await screen.findByRole('region', { name: 'โมดูลตัวอย่าง' });
    const [latest] = within(example).getAllByRole('listitem');
    expect(within(latest!).getByText(/ผู้อนุมัติ สมมุติ/)).toBeInTheDocument();
    expect(within(example).queryByText(/u-approver/)).not.toBeInTheDocument();
  });

  it('activates a Module with its approval evidence, tied to its declaration version', async () => {
    const posted: unknown[] = [];
    serve(APPROVER_ME, ({ method, path, body }) => {
      if (method === 'POST') {
        posted.push({ path, body });
        return Response.json({ moduleId: 'registry', status: 'activated' });
      }
      return Response.json({ modules: [REGISTRY, EXAMPLE] });
    });
    renderAt('/modules');

    const registry = await screen.findByRole('region', { name: 'ทะเบียนกลุ่มเปราะบาง' });
    await citeReviews(registry);
    await userEvent.type(within(registry).getByLabelText('เหตุผล'), 'ผ่านการทบทวนครบแล้ว');
    await userEvent.click(within(registry).getByRole('button', { name: 'เปิดใช้โมดูลนี้' }));

    // The saved message names the new state and takes focus; the form starts empty again,
    // so the next change never carries this one's evidence (critique F1, F7, F15).
    const saved = await within(registry).findByRole('status');
    expect(saved).toHaveTextContent('บันทึกแล้ว: เปิดใช้แล้ว');
    await waitFor(() => expect(saved).toHaveFocus());
    for (const label of REVIEW_LABELS) {
      expect(within(registry).getByLabelText(label)).toHaveValue('');
    }
    expect(within(registry).getByLabelText('เหตุผล')).toHaveValue('');
    expect(posted).toEqual([
      {
        path: '/api/module-activation/registry',
        body: {
          status: 'activated',
          processingDeclarationVersion: 'registry-draft-5',
          reviewReferences: {
            purposeAndLegalBasisReview: 'PLBR-SYN-001',
            securityReview: 'SECURITY-SYN-001',
            migrationVerification: 'MIGRATION-SYN-001',
          },
          reason: 'ผ่านการทบทวนครบแล้ว',
        },
      },
    ]);
    const example = screen.getByRole('region', { name: 'โมดูลตัวอย่าง' });
    expect(within(example).getByRole('button', { name: 'เปิดใช้อีกครั้ง' })).toBeInTheDocument();
  });

  it.each([
    ['STATUS_CHANGED', 'สถานะของโมดูลนี้เปลี่ยนไประหว่างนี้ โหลดหน้าใหม่เพื่อดูสถานะล่าสุด'],
    [
      'DECLARATION_VERSION_MISMATCH',
      'คำประกาศการประมวลผลของโมดูลนี้เปลี่ยนฉบับแล้ว โหลดหน้าใหม่แล้วอนุมัติตามฉบับล่าสุด',
    ],
  ])('says why a %s refusal saved nothing', async (code, why) => {
    serve(APPROVER_ME, ({ method }) =>
      method === 'POST'
        ? Response.json({ error: { code, message: 'x' } }, { status: 409 })
        : Response.json({ modules: [REGISTRY] }),
    );
    renderAt('/modules');

    const registry = await screen.findByRole('region', { name: 'ทะเบียนกลุ่มเปราะบาง' });
    await citeReviews(registry);
    await userEvent.type(within(registry).getByLabelText('เหตุผล'), 'ผ่านการทบทวน');
    await userEvent.click(within(registry).getByRole('button', { name: 'เปิดใช้โมดูลนี้' }));

    // The one save-failure message (#26): nothing was saved, why, and the entries are kept.
    const message = await within(registry).findByRole('group', { name: 'ยังไม่ได้บันทึก' });
    expect(within(message).getByText('ยังไม่ได้บันทึก')).toBeInTheDocument();
    expect(within(message).getByText(why)).toBeInTheDocument();
    await waitFor(() => expect(message).toHaveFocus());
  });

  // An event cannot be closed while the Module is stopped, so the way out differs (#38).
  it.each([
    [
      'an Activated Module',
      { ...AWAITING, awaitingReapproval: false },
      'โมดูลนี้มีเหตุการณ์ที่เปิดอยู่ ปิดเหตุการณ์ให้ครบก่อน แล้วจึงระงับได้',
    ],
    [
      'one Awaiting Re-approval',
      AWAITING,
      'โมดูลนี้มีเหตุการณ์ที่เปิดอยู่ อนุมัติคำประกาศฉบับใหม่และปิดเหตุการณ์ให้ครบก่อน แล้วจึงระงับได้',
    ],
  ])(
    'says that %s with an event open is not suspended, and what to do first',
    async (_who, module, why) => {
      serve(APPROVER_ME, ({ method }) =>
        method === 'POST'
          ? Response.json(
              { error: { code: 'MODULE_HAS_OPEN_EVENT', message: 'x' } },
              { status: 409 },
            )
          : Response.json({ modules: [module] }),
      );
      renderAt('/modules');
      const region = await screen.findByRole('region', { name: module.displayName });
      const choice = within(region).queryByRole('radio', { name: 'ระงับชั่วคราว' });
      if (choice) await userEvent.click(choice);
      await userEvent.type(within(region).getByLabelText('เหตุผล'), 'หยุดใช้ชั่วคราว');

      await userEvent.click(within(region).getByRole('button', { name: 'ระงับชั่วคราว' }));

      const message = await within(region).findByRole('group', { name: 'ยังไม่ได้บันทึก' });
      expect(within(message).getByText(why)).toBeInTheDocument();
    },
  );

  // Found by the Spec review: the earlier failure stayed beside the evidence's own problem.
  it('lets go of an earlier failure once the evidence is refused before sending', async () => {
    serve(APPROVER_ME, ({ method }) =>
      method === 'POST'
        ? Response.json({ error: { code: 'STATUS_CHANGED', message: 'x' } }, { status: 409 })
        : Response.json({ modules: [REGISTRY] }),
    );
    renderAt('/modules');
    const registry = await screen.findByRole('region', { name: 'ทะเบียนกลุ่มเปราะบาง' });
    await citeReviews(registry);
    await userEvent.type(within(registry).getByLabelText('เหตุผล'), 'ผ่านการทบทวน');
    await userEvent.click(within(registry).getByRole('button', { name: 'เปิดใช้โมดูลนี้' }));
    await within(registry).findByRole('group', { name: 'ยังไม่ได้บันทึก' });

    const securityReview = within(registry).getByLabelText('ผลทบทวนความปลอดภัย');
    await userEvent.clear(securityReview);
    await userEvent.type(securityReview, '   ');
    await userEvent.click(within(registry).getByRole('button', { name: 'เปิดใช้โมดูลนี้' }));

    expect(securityReview).toHaveFocus();
    expect(within(registry).queryByRole('group', { name: 'ยังไม่ได้บันทึก' })).not.toBeInTheDocument();
  });

  it('says it is saving while the change is on its way', async () => {
    serve(APPROVER_ME, ({ method }) =>
      method === 'POST'
        ? (new Promise<Response>(() => undefined) as unknown as Response)
        : Response.json({ modules: [REGISTRY] }),
    );
    renderAt('/modules');

    const registry = await screen.findByRole('region', { name: 'ทะเบียนกลุ่มเปราะบาง' });
    await citeReviews(registry);
    await userEvent.type(within(registry).getByLabelText('เหตุผล'), 'ผ่านการทบทวน');
    await userEvent.click(within(registry).getByRole('button', { name: 'เปิดใช้โมดูลนี้' }));

    expect(await within(registry).findByRole('button', { name: 'กำลังบันทึก…' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
  });

  it('says when no Module is registered', async () => {
    serve(APPROVER_ME, () => Response.json({ modules: [] }));
    renderAt('/modules');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'การเปิดใช้โมดูล' }),
    ).toBeInTheDocument();
    expect(await screen.findByText('ยังไม่มีโมดูลที่ลงทะเบียน')).toBeInTheDocument();
  });

  it.each([
    ['FORBIDDEN', 403, 'บัญชีนี้ไม่มีสิทธิ์อนุมัติการเปิดใช้โมดูล'],
    ['AUDIT_UNAVAILABLE', 503, 'ระบบบันทึกการตรวจสอบไม่พร้อม จึงไม่ได้แสดงข้อมูลใด ๆ'],
  ])('says why the list could not be shown: %s', async (code, status, message) => {
    serve(APPROVER_ME, () => Response.json({ error: { code, message: 'x' } }, { status }));
    renderAt('/modules');
    expect(await screen.findByText(message)).toBeInTheDocument();
  });
});

describe('a Module Awaiting Re-approval on the Modules screen (ADR-0040)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('says so, naming the version approved and the version declared', async () => {
    serve(APPROVER_ME, () => Response.json({ modules: [AWAITING, EXAMPLE] }));
    renderAt('/modules');

    const awaiting = await screen.findByRole('region', { name: 'โมดูลตัวอย่างที่เปลี่ยนคำประกาศ' });
    expect(within(awaiting).getByText('รออนุมัติคำประกาศฉบับใหม่')).toBeInTheDocument();
    // That the Module is stopped comes first; the two versions stand one above the other.
    const notice = within(awaiting).getByRole('group', { name: 'รออนุมัติคำประกาศฉบับใหม่' });
    expect(notice).toHaveTextContent('งานปกติและหน้าจอของโมดูลหยุดอยู่จนกว่าจะอนุมัติฉบับใหม่');
    expect(within(notice).getByText('ฉบับที่อนุมัติไว้').nextElementSibling).toHaveTextContent(
      /^example-1$/,
    );
    expect(within(notice).getByText('ฉบับที่ประกาศขณะนี้').nextElementSibling).toHaveTextContent(
      /^example-2$/,
    );

    const example = screen.getByRole('region', { name: 'โมดูลตัวอย่าง' });
    expect(within(example).queryByText('รออนุมัติคำประกาศฉบับใหม่')).not.toBeInTheDocument();
  });

  it('offers to approve the new version or to suspend, choosing neither and filling in nothing', async () => {
    serve(APPROVER_ME, () => Response.json({ modules: [AWAITING] }));
    renderAt('/modules');

    const awaiting = await screen.findByRole('region', { name: 'โมดูลตัวอย่างที่เปลี่ยนคำประกาศ' });
    const choice = within(awaiting).getByRole('group', { name: 'สิ่งที่จะทำ' });
    const approve = within(choice).getByRole('radio', { name: 'อนุมัติคำประกาศฉบับใหม่' });
    const suspend = within(choice).getByRole('radio', { name: 'ระงับชั่วคราว' });
    expect(within(choice).getAllByRole('radio')).toEqual([approve, suspend]);
    expect(approve).not.toBeChecked();
    expect(suspend).not.toBeChecked();
    // Nothing is saved before a choice: there is no button to press yet.
    expect(within(awaiting).queryByRole('button')).not.toBeInTheDocument();

    await userEvent.click(approve);

    // The references of the earlier approval are in the history, never in the fields.
    expect(within(awaiting).getByRole('list')).toHaveTextContent('SECURITY-SYN-001');
    // They may be cited again, by the approver's own hand (ADR-0040).
    const form = within(awaiting).getByRole('form', { name: 'อนุมัติฉบับใหม่หรือระงับ' });
    expect(within(form).getByRole('group', { name: 'หลักฐานการอนุมัติ' })).toHaveTextContent(
      'เลขที่จากการอนุมัติครั้งก่อนในประวัติ อ้างซ้ำได้หากเห็นว่ายังใช้ได้',
    );
    for (const label of REVIEW_LABELS) {
      expect(within(awaiting).getByLabelText(label)).toHaveValue('');
    }
    expect(within(awaiting).getByLabelText('เหตุผล')).toHaveValue('');
  });

  it('carries nothing typed for one choice over to the other', async () => {
    serve(APPROVER_ME, () => Response.json({ modules: [AWAITING] }));
    renderAt('/modules');

    const awaiting = await screen.findByRole('region', { name: 'โมดูลตัวอย่างที่เปลี่ยนคำประกาศ' });
    await userEvent.click(within(awaiting).getByRole('radio', { name: 'อนุมัติคำประกาศฉบับใหม่' }));
    await citeReviews(awaiting, '002');
    await userEvent.type(within(awaiting).getByLabelText('เหตุผล'), 'ทบทวนฉบับใหม่แล้ว');

    await userEvent.click(within(awaiting).getByRole('radio', { name: 'ระงับชั่วคราว' }));

    expect(within(awaiting).getByLabelText('เหตุผล')).toHaveValue('');

    // Nor back again: the reviews typed for the approval are gone with the choice.
    await userEvent.click(within(awaiting).getByRole('radio', { name: 'อนุมัติคำประกาศฉบับใหม่' }));
    for (const label of REVIEW_LABELS) {
      expect(within(awaiting).getByLabelText(label)).toHaveValue('');
    }
  });

  it('keeps the choice it is saving until that save has its answer', async () => {
    let answer: (response: Response) => void = () => undefined;
    serve(APPROVER_ME, ({ method }) =>
      method === 'POST'
        ? new Promise<Response>((resolve) => {
            answer = resolve;
          })
        : Response.json({ modules: [AWAITING] }),
    );
    renderAt('/modules');

    const awaiting = await screen.findByRole('region', { name: 'โมดูลตัวอย่างที่เปลี่ยนคำประกาศ' });
    const approve = within(awaiting).getByRole('radio', { name: 'อนุมัติคำประกาศฉบับใหม่' });
    await userEvent.click(approve);
    await citeReviews(awaiting, '002');
    await userEvent.type(within(awaiting).getByLabelText('เหตุผล'), 'ทบทวนฉบับใหม่แล้ว');
    await userEvent.click(within(awaiting).getByRole('button', { name: 'อนุมัติคำประกาศฉบับใหม่' }));

    await userEvent.click(within(awaiting).getByRole('radio', { name: 'ระงับชั่วคราว' }));

    expect(approve).toBeChecked();
    expect(within(awaiting).getByLabelText('เหตุผล')).toHaveValue('ทบทวนฉบับใหม่แล้ว');

    answer(Response.json({ moduleId: AWAITING.moduleId, status: 'activated' }));
    expect(await within(awaiting).findByRole('status')).toHaveTextContent(
      'บันทึกแล้ว: อนุมัติคำประกาศฉบับ example-2',
    );
  });

  // The server gives the one code where the version is approved already, and where the Module's
  // status changed meanwhile to one that cannot become Activated: the words hold for both.
  it('says the version can no longer be approved here, where the page was out of date', async () => {
    serve(APPROVER_ME, ({ method }) =>
      method === 'POST'
        ? Response.json(
            { error: { code: 'TRANSITION_NOT_ALLOWED', message: 'x' } },
            { status: 409 },
          )
        : Response.json({ modules: [AWAITING] }),
    );
    renderAt('/modules');

    const awaiting = await screen.findByRole('region', { name: 'โมดูลตัวอย่างที่เปลี่ยนคำประกาศ' });
    await userEvent.click(within(awaiting).getByRole('radio', { name: 'อนุมัติคำประกาศฉบับใหม่' }));
    await citeReviews(awaiting, '002');
    await userEvent.type(within(awaiting).getByLabelText('เหตุผล'), 'ทบทวนฉบับใหม่แล้ว');
    await userEvent.click(within(awaiting).getByRole('button', { name: 'อนุมัติคำประกาศฉบับใหม่' }));

    const message = await within(awaiting).findByRole('group', { name: 'ยังไม่ได้บันทึก' });
    expect(message).toHaveTextContent(
      'อนุมัติคำประกาศฉบับนี้ไม่ได้แล้ว เพราะสถานะของโมดูลหรือฉบับที่อนุมัติไว้เปลี่ยนไประหว่างนี้ โหลดหน้าใหม่เพื่อดูสถานะล่าสุด',
    );
    expect(message).not.toHaveTextContent('สถานะนี้เปลี่ยนไปเป็นสถานะที่เลือกไม่ได้');
  });

  it('approves the version declared, and says what was saved', async () => {
    const posted: unknown[] = [];
    serve(APPROVER_ME, ({ method, path, body }) => {
      if (method === 'POST') {
        posted.push({ path, body });
        return Response.json({ moduleId: AWAITING.moduleId, status: 'activated' });
      }
      return Response.json({ modules: [AWAITING] });
    });
    renderAt('/modules');

    const awaiting = await screen.findByRole('region', { name: 'โมดูลตัวอย่างที่เปลี่ยนคำประกาศ' });
    await userEvent.click(within(awaiting).getByRole('radio', { name: 'อนุมัติคำประกาศฉบับใหม่' }));
    const form = within(awaiting).getByRole('form', { name: 'อนุมัติฉบับใหม่หรือระงับ' });
    // The versions in the order the notice and the history give them, each named outright.
    expect(form).toHaveTextContent('อนุมัติคำประกาศฉบับใหม่: example-1 → example-2');
    expect(form).toHaveTextContent('โมดูลจะกลับมาทำงาน และใช้ข้อมูลตามคำประกาศฉบับ example-2');
    // What the button does is read out with it, not only shown above the fields.
    expect(
      within(form).getByRole('button', { name: 'อนุมัติคำประกาศฉบับใหม่' }),
    ).toHaveAccessibleDescription(
      'อนุมัติคำประกาศฉบับใหม่: example-1 → example-2 โมดูลจะกลับมาทำงาน และใช้ข้อมูลตามคำประกาศฉบับ example-2',
    );
    await citeReviews(form, '002');
    await userEvent.type(within(form).getByLabelText('เหตุผล'), 'ทบทวนฉบับใหม่แล้ว');
    await userEvent.click(within(form).getByRole('button', { name: 'อนุมัติคำประกาศฉบับใหม่' }));

    const saved = await within(awaiting).findByRole('status');
    expect(saved).toHaveTextContent('บันทึกแล้ว: อนุมัติคำประกาศฉบับ example-2');
    await waitFor(() => expect(saved).toHaveFocus());
    expect(posted).toEqual([
      {
        path: '/api/module-activation/example-redeclared',
        body: {
          status: 'activated',
          processingDeclarationVersion: 'example-2',
          reviewReferences: {
            purposeAndLegalBasisReview: 'PLBR-SYN-002',
            securityReview: 'SECURITY-SYN-002',
            migrationVerification: 'MIGRATION-SYN-002',
          },
          reason: 'ทบทวนฉบับใหม่แล้ว',
        },
      },
    ]);
  });

  it('suspends instead, saying the new version stays unapproved and the Module stays stopped', async () => {
    const posted: unknown[] = [];
    serve(APPROVER_ME, ({ method, body }) => {
      if (method === 'POST') {
        posted.push(body);
        return Response.json({ moduleId: AWAITING.moduleId, status: 'suspended' });
      }
      return Response.json({ modules: [AWAITING] });
    });
    renderAt('/modules');

    const awaiting = await screen.findByRole('region', { name: 'โมดูลตัวอย่างที่เปลี่ยนคำประกาศ' });
    await userEvent.click(within(awaiting).getByRole('radio', { name: 'ระงับชั่วคราว' }));
    const form = within(awaiting).getByRole('form', { name: 'อนุมัติฉบับใหม่หรือระงับ' });
    expect(form).toHaveTextContent('เปิดใช้แล้ว → ระงับชั่วคราว โดยยังไม่อนุมัติคำประกาศฉบับ example-2');
    expect(form).toHaveTextContent('งานปกติและหน้าจอของโมดูลยังหยุดต่อไปจนกว่าจะเปิดใช้อีกครั้ง');
    expect(form).not.toHaveTextContent('จะหยุด แต่');
    // A suspension stops the use of data, so it cites a reason and no review.
    expect(within(form).queryByRole('group', { name: 'หลักฐานการอนุมัติ' })).not.toBeInTheDocument();
    expect(within(form).getAllByRole('textbox')).toEqual([within(form).getByLabelText('เหตุผล')]);
    await userEvent.type(within(form).getByLabelText('เหตุผล'), 'ยังไม่ได้ทบทวนฉบับใหม่');
    await userEvent.click(within(form).getByRole('button', { name: 'ระงับชั่วคราว' }));

    expect(await within(awaiting).findByRole('status')).toHaveTextContent('บันทึกแล้ว: ระงับชั่วคราว');
    expect(posted).toEqual([
      {
        status: 'suspended',
        processingDeclarationVersion: 'example-2',
        reason: 'ยังไม่ได้ทบทวนฉบับใหม่',
      },
    ]);
  });

  it('shows an approved new version in the history as a change of version, not of status', async () => {
    const reapproved = {
      ...AWAITING,
      awaitingReapproval: false,
      approvedVersion: 'example-2',
      history: [
        ...AWAITING.history,
        {
          fromStatus: 'activated',
          toStatus: 'activated',
          processingDeclarationVersion: 'example-2',
          reviewReferences: {
            purposeAndLegalBasisReview: 'PLBR-SYN-002',
            securityReview: 'SECURITY-SYN-002',
            migrationVerification: 'MIGRATION-SYN-002',
          },
          reason: 'ทบทวนฉบับใหม่แล้ว',
          approvedBy: { userId: 'u-approver', displayName: 'ผู้อนุมัติ สมมุติ' },
          changedAt: '2026-12-12T04:00:00.000Z',
        },
      ],
    };
    serve(APPROVER_ME, () => Response.json({ modules: [reapproved] }));
    renderAt('/modules');

    const module = await screen.findByRole('region', { name: 'โมดูลตัวอย่างที่เปลี่ยนคำประกาศ' });
    const [newest, oldest] = within(module).getAllByRole('listitem');
    expect(newest).toHaveTextContent('อนุมัติคำประกาศฉบับใหม่: example-1 → example-2');
    expect(newest).not.toHaveTextContent('เปิดใช้แล้ว → เปิดใช้แล้ว');
    expect(newest).toHaveTextContent('ผลทบทวนความปลอดภัยSECURITY-SYN-002');
    // The version it approved is said once, whole, and left alone by a browser's translation.
    const approved = within(module).getByRole('list');
    expect(within(approved).getAllByText('example-2')).toHaveLength(1);
    expect(within(approved).getByText('example-2')).toHaveAttribute('translate', 'no');
    expect(
      within(module).getByRole('heading', { name: 'ประวัติการเปลี่ยนสถานะและการอนุมัติคำประกาศ' }),
    ).toBeInTheDocument();
    // Activated since it was first activated; the approval of the version has its own stamp.
    const since = (iso: string) => `ตั้งแต่ ${timeText(iso)} · ผู้อนุมัติ สมมุติ`;
    expect(within(module).getByText(since('2026-12-09T02:15:00.000Z'))).toBeInTheDocument();
    expect(within(module).queryByText(since('2026-12-12T04:00:00.000Z'))).not.toBeInTheDocument();
    expect(
      within(module).getByText(
        (_text, element) =>
          element?.tagName === 'SPAN' &&
          element.textContent ===
            `อนุมัติคำประกาศฉบับ example-2 เมื่อ ${timeText('2026-12-12T04:00:00.000Z')} · ผู้อนุมัติ สมมุติ`,
      ),
    ).toBeInTheDocument();
    expect(oldest).toHaveTextContent('ยังไม่เปิดใช้ → เปิดใช้แล้ว');
    // Approved again, it is an Activated Module like any other: only suspension is offered.
    expect(within(module).queryByRole('radio')).not.toBeInTheDocument();
    expect(within(module).getByRole('button', { name: 'ระงับชั่วคราว' })).toBeInTheDocument();
  });
});
