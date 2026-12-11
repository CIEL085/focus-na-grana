import { describe, expect, it } from 'vitest';

import { THEME_STORAGE_KEY, themePreferenceFromStorageEvent } from './theme-context';

describe('themePreferenceFromStorageEvent', () => {
  it('outra aba limpou o localStorage (key null): volta para "system"', () => {
    expect(themePreferenceFromStorageEvent(null, null)).toBe('system');
  });

  it('outra aba trocou o tema', () => {
    expect(themePreferenceFromStorageEvent(THEME_STORAGE_KEY, 'light')).toBe('light');
    expect(themePreferenceFromStorageEvent(THEME_STORAGE_KEY, null)).toBe('system');
    expect(themePreferenceFromStorageEvent(THEME_STORAGE_KEY, 'roxo')).toBe('system');
  });

  it('ignora outras chaves', () => {
    expect(themePreferenceFromStorageEvent('fng-ui-preferences', '{}')).toBeNull();
  });
});
