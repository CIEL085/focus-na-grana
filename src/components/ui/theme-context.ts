import { createContext, useContext } from 'react';

export type ThemePreference = 'dark' | 'light' | 'system';
export type ResolvedTheme = 'dark' | 'light';

/** Mesma chave e mesmos valores do script anti-flash do index.html. */
export const THEME_STORAGE_KEY = 'fng-theme';

export function isThemePreference(value: unknown): value is ThemePreference {
  return value === 'dark' || value === 'light' || value === 'system';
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
