import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';

import { useReducedMotionEffective } from '@/stores/ui-preferences';

import {
  isThemePreference,
  THEME_STORAGE_KEY,
  ThemeContext,
  themePreferenceFromStorageEvent,
  type ResolvedTheme,
  type ThemeContextValue,
  type ThemePreference,
} from './theme-context';

const DARK_QUERY = '(prefers-color-scheme: dark)';
const TRANSITION_CLASS = 'theme-transition';
const TRANSITION_MS = 300;
let transitionTimer: number | undefined;

function readStoredPreference(): ThemePreference {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    return isThemePreference(saved) ? saved : 'system';
  } catch {
    return 'system';
  }
}

function subscribeSystemTheme(onChange: () => void): () => void {
  const mq = window.matchMedia(DARK_QUERY);
  mq.addEventListener('change', onChange);
  return () => {
    mq.removeEventListener('change', onChange);
  };
}

/**
 * Mantém o tema ao vivo. O script do index.html já aplicou `data-theme` antes da primeira pintura,
 * então aqui só sincronizamos: troca de preferência, mudança do sistema (em "Sistema") e outras abas.
 */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const [preference, setPreferenceState] = useState<ThemePreference>(readStoredPreference);
  const systemDark = useSyncExternalStore(
    subscribeSystemTheme,
    () => window.matchMedia(DARK_QUERY).matches,
    () => true,
  );
  const reducedMotion = useReducedMotionEffective();

  const resolvedTheme: ResolvedTheme = preference === 'system' ? (systemDark ? 'dark' : 'light') : preference;

  useLayoutEffect(() => {
    const root = document.documentElement;
    if (root.dataset.theme === resolvedTheme) return;

    // Transição de cor só na troca (nunca no carregamento, que já veio certo do index.html)
    if (!reducedMotion) {
      window.clearTimeout(transitionTimer);
      root.classList.add(TRANSITION_CLASS);
      transitionTimer = window.setTimeout(() => {
        root.classList.remove(TRANSITION_CLASS);
      }, TRANSITION_MS);
    }
    root.dataset.theme = resolvedTheme;
  }, [resolvedTheme, reducedMotion]);

  // Outra aba trocou o tema ou limpou o storage
  useEffect(() => {
    function onStorage(event: StorageEvent) {
      const next = themePreferenceFromStorageEvent(event.key, event.newValue);
      if (next !== null) setPreferenceState(next);
    }
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const setPreference = useCallback((next: ThemePreference) => {
    setPreferenceState(next);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // Navegação privada sem storage: o tema vale só nesta sessão
    }
  }, []);

  const value = useMemo<ThemeContextValue>(
    () => ({ preference, resolvedTheme, setPreference }),
    [preference, resolvedTheme, setPreference],
  );

  return <ThemeContext value={value}>{children}</ThemeContext>;
}
