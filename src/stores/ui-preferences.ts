import { useSyncExternalStore } from 'react';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

/** 'system' segue o prefers-reduced-motion do sistema; 'reduce' e 'normal' sobrescrevem. */
export type ReducedMotionPreference = 'system' | 'reduce' | 'normal';
export type TipsFrequency = 'low' | 'normal' | 'high';

interface UiPreferencesState {
  reducedMotion: ReducedMotionPreference;
  mascotEnabled: boolean;
  tipsFrequency: TipsFrequency;
  /** Sidebar recolhida no desktop (só ícones). No tablet ela sempre começa recolhida. */
  sidebarCollapsed: boolean;
  setReducedMotion: (value: ReducedMotionPreference) => void;
  setMascotEnabled: (value: boolean) => void;
  setTipsFrequency: (value: TipsFrequency) => void;
  setSidebarCollapsed: (value: boolean) => void;
}

export const useUiPreferences = create<UiPreferencesState>()(
  persist(
    (set) => ({
      reducedMotion: 'system',
      mascotEnabled: true,
      tipsFrequency: 'normal',
      sidebarCollapsed: false,
      setReducedMotion: (reducedMotion) => {
        set({ reducedMotion });
      },
      setMascotEnabled: (mascotEnabled) => {
        set({ mascotEnabled });
      },
      setTipsFrequency: (tipsFrequency) => {
        set({ tipsFrequency });
      },
      setSidebarCollapsed: (sidebarCollapsed) => {
        set({ sidebarCollapsed });
      },
    }),
    {
      name: 'fng-ui-preferences',
      version: 1,
      storage: createJSONStorage(() => localStorage),
      partialize: ({ reducedMotion, mascotEnabled, tipsFrequency, sidebarCollapsed }) => ({
        reducedMotion,
        mascotEnabled,
        tipsFrequency,
        sidebarCollapsed,
      }),
    },
  ),
);

/** Regra única: a preferência do app vence; em 'system' vale o sistema operacional. */
export function resolveReducedMotion(preference: ReducedMotionPreference, systemPrefersReduce: boolean): boolean {
  if (preference === 'reduce') return true;
  if (preference === 'normal') return false;
  return systemPrefersReduce;
}

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

function subscribeSystemReducedMotion(onChange: () => void): () => void {
  const mq = window.matchMedia(REDUCED_MOTION_QUERY);
  mq.addEventListener('change', onChange);
  return () => {
    mq.removeEventListener('change', onChange);
  };
}

/** prefers-reduced-motion do sistema, ao vivo. */
export function useSystemReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribeSystemReducedMotion,
    () => window.matchMedia(REDUCED_MOTION_QUERY).matches,
    () => false,
  );
}

/**
 * `true` quando as animações devem ser reduzidas (sem deslocamento nem escala; só fades curtos ou nada).
 * Combina o prefers-reduced-motion do sistema com a preferência "animações reduzidas" do app.
 */
export function useReducedMotion(): boolean {
  const preference = useUiPreferences((s) => s.reducedMotion);
  const system = useSystemReducedMotion();
  return resolveReducedMotion(preference, system);
}
