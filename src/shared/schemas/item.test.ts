import { describe, expect, it } from 'vitest';
import { createItemSchema } from './item';

describe('createItemSchema', () => {
  it('trims valid titles', () => {
    const parsed = createItemSchema.parse({ title: '  Ship template  ' });
    expect(parsed.title).toBe('Ship template');
  });

  it('rejects blank titles', () => {
    const result = createItemSchema.safeParse({ title: '   ' });
    expect(result.success).toBe(false);
  });

  it('rejects titles longer than 120 characters', () => {
    const result = createItemSchema.safeParse({ title: 'a'.repeat(121) });
    expect(result.success).toBe(false);
  });

  // SQLite's length() stops at a NUL, so the items table rejects or mis-measures such titles.
  it.each(['\u0000', '\u0000abc', 'abc\u0000def'])(
    'rejects a title containing a NUL (%j)',
    (title) => {
      const result = createItemSchema.safeParse({ title });
      expect(result.success).toBe(false);
    },
  );
});
