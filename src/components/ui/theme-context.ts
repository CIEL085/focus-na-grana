import { createContext, useContext } from 'react';

export type ThemePreference = 'dark' | 'light' | 'system';
export type ResolvedTheme = 'dark' | 'light';

/** Mesma chave e mesmos valores do script anti-flash do index.html. */
export const THEME_STORAGE_KEY = 'fng-theme';

export function isThemePreference(value: unknown): value is ThemePreference {
  return value === 'dark' || value === 'light' || value === 'system';
}

/**
 * Preferência que um evento `storage` (outra aba) impõe, ou `null` se o evento não é do tema.
 * `key === null` é o `localStorage.clear()`: a preferência salva sumiu, então volta ao padrão 'system'.
 */
export function themePreferenceFromStorageEvent(key: string | null, newValue: string | null): ThemePreference | null {
  if (key === null) return 'system';
  if (key !== THEME_STORAGE_KEY) return null;
  return isThemePreference(newValue) ? newValue : 'system';
}

export interface ThemeContextValue {
  /** O que a pessoa escolheu (Escuro, Claro ou Sistema). */
  preference: ThemePreference;
  /** O tema aplicado de fato em `<html data-theme>`. */
  resolvedTheme: ResolvedTheme;
  setPreference: (preference: ThemePreference) => void;
}

export const ThemeContext = createContext<ThemeContextValue | null>(null);

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme precisa estar dentro do <ThemeProvider>');
  return ctx;
}
