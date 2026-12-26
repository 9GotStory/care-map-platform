import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { vi } from 'vitest';
import { App } from '@/App';

export function renderApp(path = '/') {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

type Answer = () => Response | Promise<Response>;

/** Stubs the API. The answers may be replaced during a test, as when someone signs in. */
export function stubApi(answers: Record<string, Answer>) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const request = new Request(new URL(String(input), 'http://localhost'), init);
    const key = `${request.method} ${new URL(request.url).pathname}`;
    const answer = answers[key];
    if (!answer) {
      throw new Error(`No answer stubbed for ${key}`);
    }
    return answer();
  });
}

function refusal(status: number, code: string): Answer {
  return () => Response.json({ error: { code, message: 'ถูกปฏิเสธ' } }, { status });
}

export const notSignedIn = refusal(401, 'NOT_SIGNED_IN');
export const noUsableAccount = refusal(403, 'NO_USABLE_ACCOUNT');
export const done: Answer = () => new Response(null, { status: 204 });

export const officeStaff = {
  name: 'สมมติ เจ้าหน้าที่',
  role: 'district_health_office_staff',
  isSystemAdministrator: false,
  serviceUnit: null,
};
export const unitStaff = {
  name: 'สมมติ รพ.สต.',
  role: 'service_unit_staff',
  isSystemAdministrator: false,
  serviceUnit: { code: 'U1', name: 'รพ.สต.สมมติหนึ่ง' },
};
export const signedInAs =
  (user: object = officeStaff): Answer =>
  () =>
    Response.json(user);
