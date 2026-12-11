import { describe, expect, it } from 'vitest';

import { resolveReducedMotion, sanitizePersistedUiPreferences } from './ui-preferences';

describe('resolveReducedMotion', () => {
  it('em "system" segue o sistema operacional', () => {
    expect(resolveReducedMotion('system', true)).toBe(true);
    expect(resolveReducedMotion('system', false)).toBe(false);
  });

  it('"reduce" reduz mesmo com o sistema liberando animação', () => {
    expect(resolveReducedMotion('reduce', false)).toBe(true);
    expect(resolveReducedMotion('reduce', true)).toBe(true);
  });
});

describe('sanitizePersistedUiPreferences', () => {
  it('migra o antigo "normal" para "system" (o app nunca anula a redução do sistema)', () => {
    expect(sanitizePersistedUiPreferences({ reducedMotion: 'normal' })).toEqual({ reducedMotion: 'system' });
  });

  it('mantém valores válidos e descarta os inválidos', () => {
    expect(
      sanitizePersistedUiPreferences({
        reducedMotion: 'reduce',
        mascotEnabled: false,
        tipsFrequency: 'high',
        sidebarCollapsed: true,
      }),
    ).toEqual({ reducedMotion: 'reduce', mascotEnabled: false, tipsFrequency: 'high', sidebarCollapsed: true });
    expect(sanitizePersistedUiPreferences({ reducedMotion: 'sempre', mascotEnabled: 'sim', tipsFrequency: 3 })).toEqual(
      {},
    );
    expect(sanitizePersistedUiPreferences(null)).toEqual({});
    expect(sanitizePersistedUiPreferences('lixo')).toEqual({});
  });
});
