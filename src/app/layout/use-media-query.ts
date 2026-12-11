import { useCallback, useSyncExternalStore } from 'react';

/** Desktop é > 1024px; tablet 640–1024px (1024 exato é tablet); celular < 640px (§3). */
export const DESKTOP_QUERY = '(width > 1024px)';
/** A partir do `sm` do Tailwind (640px) a sidebar existe; abaixo dela vale a barra inferior. */
export const SIDEBAR_QUERY = '(width >= 40rem)';

/** Media query ao vivo. O valor inicial já sai certo no primeiro render (sem pulo de layout). */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const mq = window.matchMedia(query);
      mq.addEventListener('change', onChange);
      return () => {
        mq.removeEventListener('change', onChange);
      };
    },
    [query],
  );
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false,
  );
}
