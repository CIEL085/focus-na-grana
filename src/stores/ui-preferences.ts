import { useSyncExternalStore } from 'react';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

/**
 * 'system' segue o prefers-reduced-motion do sistema; 'reduce' reduz sempre.
 * Não existe "normal": a preferência do app nunca anula a redução pedida pelo sistema.
 */
export type ReducedMotionPreference = 'system' | 'reduce';
export type TipsFrequency = 'low' | 'normal' | 'high';

interface PersistedUiPreferences {
  reducedMotion: ReducedMotionPreference;
  mascotEnabled: boolean;
  tipsFrequency: TipsFrequency;
  /** Sidebar recolhida no desktop (só ícones). No tablet ela sempre começa recolhida. */
  sidebarCollapsed: boolean;
}

interface UiPreferencesState extends PersistedUiPreferences {
  setReducedMotion: (value: ReducedMotionPreference) => void;
  setMascotEnabled: (value: boolean) => void;
  setTipsFrequency: (value: TipsFrequency) => void;
  setSidebarCollapsed: (value: boolean) => void;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/**
 * Lê o que estava salvo no localStorage descartando valores inválidos. O antigo 'normal'
 * (que anulava o sistema) vira 'system'.
 */
export function sanitizePersistedUiPreferences(persisted: unknown): Partial<PersistedUiPreferences> {
  if (!isRecord(persisted)) return {};
  const result: Partial<PersistedUiPreferences> = {};
  const { reducedMotion, mascotEnabled, tipsFrequency, sidebarCollapsed } = persisted;
  if (reducedMotion === 'system' || reducedMotion === 'reduce') result.reducedMotion = reducedMotion;
  else if (reducedMotion === 'normal') result.reducedMotion = 'system';
  if (typeof mascotEnabled === 'boolean') result.mascotEnabled = mascotEnabled;
  if (tipsFrequency === 'low' || tipsFrequency === 'normal' || tipsFrequency === 'high') {
    result.tipsFrequency = tipsFrequency;
  }
  if (typeof sidebarCollapsed === 'boolean') result.sidebarCollapsed = sidebarCollapsed;
  return result;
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
      partialize: ({ reducedMotion, mascotEnabled, tipsFrequency, sidebarCollapsed }): PersistedUiPreferences => ({
        reducedMotion,
        mascotEnabled,
        tipsFrequency,
        sidebarCollapsed,
      }),
      // Toda leitura do storage passa pela validação (inclui a migração de 'normal' para 'system')
      merge: (persisted, current) => ({ ...current, ...sanitizePersistedUiPreferences(persisted) }),
    },
  ),
);

/** Regra única (CONTRATOS, Motion): reduz se o sistema pede OU se o app está em 'reduce'. */
export function resolveReducedMotion(preference: ReducedMotionPreference, systemPrefersReduce: boolean): boolean {
  return systemPrefersReduce || preference === 'reduce';
}

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

function subscribeSystemReducedMotion(onChange: () => void): () => void {
  const mq = window.matchMedia(REDUCED_MOTION_QUERY);
  mq.addEventListener('change', onChange);
  return () => {
    mq.removeEventListener('change', onChange);
  };
}

/**
 * Hook único de motion: `true` quando as animações devem ser reduzidas (sem deslocamento nem escala;
 * só fades curtos ou nada). Combina o prefers-reduced-motion do sistema, ao vivo, com a preferência do app.
 */
export function useReducedMotionEffective(): boolean {
  const preference = useUiPreferences((s) => s.reducedMotion);
  const system = useSyncExternalStore(
    subscribeSystemReducedMotion,
    () => window.matchMedia(REDUCED_MOTION_QUERY).matches,
    () => false,
  );
  return resolveReducedMotion(preference, system);
}
