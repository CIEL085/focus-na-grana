import { describe, expect, it } from 'vitest';

import { resolveReducedMotion } from './ui-preferences';

describe('resolveReducedMotion', () => {
  it('em "system" segue o sistema operacional', () => {
    expect(resolveReducedMotion('system', true)).toBe(true);
    expect(resolveReducedMotion('system', false)).toBe(false);
  });

  it('a preferência do app vence o sistema', () => {
    expect(resolveReducedMotion('reduce', false)).toBe(true);
    expect(resolveReducedMotion('normal', true)).toBe(false);
  });
});
