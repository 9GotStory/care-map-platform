import { env } from 'cloudflare:workers';
import localWorker from '../index.local';

/** Chooses a Test Identity, as the page on a developer's machine does. */
export async function chooseTestIdentity(email: string): Promise<Response> {
  return localWorker.request(
    '/api/test-identity/sign-in',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    },
    env,
  );
}

/** The Cookie header a browser would send after this response: empty once the cookie is removed. */
export function cookieAfter(response: Response): string {
  const [cookie = '', ...attributes] = (response.headers.getSetCookie()[0] ?? '').split('; ');
  return attributes.includes('Max-Age=0') ? '' : cookie;
}
