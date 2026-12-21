import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * The headers every page and static asset is served with (#32; ADR-0031, BEH-055): Cloudflare
 * reads them from public/_headers. The API sets its own, tested through the Worker.
 */

/** The headers `_headers` gives every path, by lower-case name. */
function headersOfEveryPath(): Map<string, string> {
  const lines = readFileSync(new URL('../../public/_headers', import.meta.url), 'utf8').split('\n');
  const start = lines.indexOf('/*');
  const block = lines.slice(start + 1);
  const end = block.findIndex((line) => !line.startsWith('  '));
  return new Map(
    block.slice(0, end === -1 ? undefined : end).map((line) => {
      const [name = '', ...value] = line.trim().split(':');
      return [name.toLowerCase(), value.join(':').trim()];
    }),
  );
}

describe('the Content Security Policy of the pages', () => {
  const policy = new Map(
    (headersOfEveryPath().get('content-security-policy') ?? '').split(';').map((directive) => {
      const [name = '', ...sources] = directive.trim().split(/\s+/);
      return [name, sources];
    }),
  );

  it('refuses whatever is not listed, and any frame, plugin or base address', () => {
    expect(policy.get('default-src')).toEqual(["'none'"]);
    expect(policy.get('object-src')).toEqual(["'none'"]);
    expect(policy.get('frame-ancestors')).toEqual(["'none'"]);
    expect(policy.get('base-uri')).toEqual(["'none'"]);
  });

  it.each(['script-src', 'style-src', 'font-src', 'img-src', 'connect-src', 'form-action'])(
    'lets %s reach Care Map itself',
    (directive) => {
      expect(policy.get(directive)).toEqual(["'self'"]);
    },
  );

  // No outside service is approved yet: OI-35 adds the first, with the External Service Registry.
  it('names no outside service, inline code or eval', () => {
    expect([...new Set([...policy.values()].flat())].sort()).toEqual(["'none'", "'self'"]);
  });
});

it('sends no address of a page along with a request, and guesses no content type', () => {
  expect(headersOfEveryPath().get('referrer-policy')).toBe('no-referrer');
  expect(headersOfEveryPath().get('x-content-type-options')).toBe('nosniff');
});
