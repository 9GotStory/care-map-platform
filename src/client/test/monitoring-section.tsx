import { focusManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { vi } from 'vitest';
import { App } from '@/App';
import { DISTRICT_HEALTH_OFFICE } from '@/test/district-health-office';
import { HUB } from '@/test/person-hub';

/**
 * The person page with its PM2.5 section, the API faked at the fetch boundary, for the tests of
 * what the section shows (#44, #50). Synthetic Data only (ADR-0018).
 */

export const PERSON_PATH = '/api/modules/registry/people/handle-one';
export const MONITORING = '/api/modules/pm25/people/handle-one/monitoring';

export const me = (role: string, activatedModules = ['registry', 'pm25']) => ({
  user: { userId: 'u-monitoring', displayName: 'สมศรี ทดสอบ' },
  roles: [role === 'service_unit_staff' ? { role, serviceUnitId: 'SU-SYN-01' } : { role }],
  permissionSets: [],
  syntheticDataLabel: true,
  districtHealthOffice: DISTRICT_HEALTH_OFFICE,
  activatedModules,
});
export const UNIT = me('service_unit_staff');

export const RECORDED = { at: '2026-12-13T03:00:00.000Z', by: 'สมศรี ทดสอบ' };
export const PERSON = {
  ...HUB,
  fullName: 'นางสมมติ ฝุ่นเยอะ',
  sex: 'female',
  age: { years: 78, basis: 'year' },
  dateOfBirth: { precision: 'year', year: 1948 },
  recordedAge: null,
  responsibleUnit: { kind: 'unit', serviceUnitId: 'SU-SYN-01', name: 'รพ.สต.ทดสอบหนึ่ง' },
  registrationStatus: 'active',
  vitalStatus: 'alive',
  adl: { state: 'not_assessed' },
  memberships: { current: [], earlier: [] },
  adlHistory: [],
  dwelling: null,
  nationalId: { answer: 'reason', reason: 'no_card' },
  recorded: {
    identity: RECORDED,
    nationalId: RECORDED,
    dwelling: null,
    residence: null,
    health: null,
    responsibleUnit: RECORDED,
  },
  coResidents: [],
  contactNumbers: [],
  caregiver: { state: 'not_recorded' },
  caregivers: [],
  healthVolunteers: [],
  careNetworkHistory: [],
  devices: { state: 'not_recorded' },
  deviceHistory: [],
  toComplete: [],
  careHistory: [],
};

export const CRITERIA = {
  version: 'enrollment-synthetic-1',
  synthetic: true,
  statement: 'พึ่งพาเครื่องผลิตออกซิเจน ถังออกซิเจน หรือเครื่องช่วยหายใจอยู่ตอนนี้',
};
export const APPROVED = {
  enrollment: CRITERIA.version,
  episode_rules: null,
  level_bands: null,
  warning_sign_screening: null,
  follow_up_guidance: null,
  hazard_risk_assessment: null,
};
/** Relied on from 1 December in Thailand. */
export const CYLINDER = {
  handle: 'reason-cylinder',
  device: 'oxygen_cylinder',
  since: '2026-11-30T17:00:00.000Z',
};
export const VENTILATOR = {
  handle: 'reason-ventilator',
  device: 'home_ventilator',
  since: '2026-12-04T17:00:00.000Z',
};
/** Nothing issued yet, for someone not under Individual Monitoring. */
export const NOTHING_ISSUED = {
  kinds: [{ code: 'air_purifier', label: 'เครื่องฟอกอากาศ' }],
  issuing: { open: false, because: 'not_enrolled' },
  out: [],
  returned: [],
};
export const ELIGIBLE = {
  approvedCriteria: APPROVED,
  criteria: CRITERIA,
  eligibility: { state: 'eligible', reasons: [CYLINDER] },
  enrolling: { open: true },
  enrollment: null,
  followUps: [],
  equipment: NOTHING_ISSUED,
  earlier: [],
};
export const ENROLLMENT = {
  handle: 'enrollment-one',
  criteria: { version: CRITERIA.version, synthetic: true },
  reason: { device: 'oxygen_cylinder', since: CYLINDER.since, until: null },
  started: {
    effectiveAt: '2026-12-09T17:00:00.000Z',
    enteredAt: '2026-12-12T03:00:00.000Z',
    by: 'สมหญิง ทดสอบ',
    organization: { kind: 'unit', name: 'รพ.สต.ทดสอบหนึ่ง' },
  },
};
export const ENROLLED = {
  ...ELIGIBLE,
  enrolling: { open: false, because: 'already_enrolled' },
  enrollment: ENROLLMENT,
};
export const PAST = {
  criteria: ENROLLMENT.criteria,
  reason: ENROLLMENT.reason,
  started: ENROLLMENT.started,
};
export const ENDED = {
  ...ELIGIBLE,
  earlier: [
    {
      ...PAST,
      ended: {
        effectiveAt: '2026-12-13T17:00:00.000Z',
        enteredAt: '2026-12-15T03:00:00.000Z',
        by: 'สมชาย ทดสอบ',
        organization: { kind: 'district_health_office' },
      },
      endReason: 'ไม่ต้องใช้ออกซิเจนแล้ว (สมมติ)',
      endedBecause: null,
    },
  ],
};

export interface Call {
  method: string;
  path: string;
  body: unknown;
}

/** Fakes the API: the section as `read` gives it, and `answer` for whatever is posted. */
export function serve(
  read: () => unknown,
  answer: (call: Call) => Response | Promise<Response> = () => refusal('NOT_FOUND', 404),
  session: unknown = UNIT,
) {
  const calls: Call[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const request = new Request(new URL(String(input), 'https://caremap.test'), init);
    const path = new URL(request.url).pathname;
    if (path === '/api/me') return Response.json(session);
    if (path === '/api/open-events') return Response.json({ entries: [], incomplete: false });
    const posted = request.method === 'POST';
    const call = { method: request.method, path, body: posted ? await request.json() : undefined };
    calls.push(call);
    if (posted) return await answer(call);
    if (path === PERSON_PATH) return Response.json({ person: PERSON });
    if (path === MONITORING) {
      const view = await read();
      return view instanceof Response ? view : Response.json(view);
    }
    return refusal('NOT_FOUND', 404);
  });
  return calls;
}

export const refusal = (code: string, status: number) =>
  Response.json({ error: { code, message: 'x' } }, { status });

export function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/person#handle-one']}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

export const section = () => screen.findByRole('region', { name: 'ฝุ่น PM2.5' });
/** The section once read. */
export async function readSection() {
  const region = await section();
  await within(region).findByText('การประเมินความเสี่ยง');
  return region;
}
/** What an element says, its spaces (no-break ones too) read as one. */
export const textOf = (element: HTMLElement) => element.textContent?.replace(/\s+/g, ' ').trim();

/** Comes back to the page, which reads the section again. */
export const comeBack = () =>
  act(() => {
    focusManager.setFocused(false);
    focusManager.setFocused(true);
  });

/** Types a day in place of today's. */
export async function enterDay(form: HTMLElement, day: string) {
  const field = within(form).getByLabelText('วัน');
  await userEvent.clear(field);
  await userEvent.type(field, day);
}

export async function openForm(opener: string | RegExp, name: string | RegExp) {
  const region = await readSection();
  await userEvent.click(within(region).getByRole('button', { name: opener }));
  return within(region).getByRole('form', { name });
}
