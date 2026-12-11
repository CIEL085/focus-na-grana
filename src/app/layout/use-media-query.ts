import { useCallback, useSyncExternalStore } from 'react';

/** Desktop é > 1024px; tablet 640–1024px; celular < 640px (§3). */
export const DESKTOP_QUERY = '(min-width: 1024px)';
export const TABLET_UP_QUERY = '(min-width: 640px)';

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
