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
});
