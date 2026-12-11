import { create } from 'zustand';

import { pickMixedTip, pickTip } from '@/components/mascot/tips';
import { useUiPreferences } from '@/stores/ui-preferences';
import type { MascotState } from '@/types';

/** Estado efetivo: override de dev > reação pontual > estado derivado dos dados. */
export function resolveMascotState(s: {
  devOverride: MascotState | null;
  reaction: { state: MascotState } | null;
  derivedState: MascotState;
}): MascotState {
  return s.devOverride ?? s.reaction?.state ?? s.derivedState;
}

export interface MascotTip {
  text: string;
  /** Muda a cada nova dica: serve de chave para reiniciar a digitação e o tempo do balão. */
  id: number;
}

interface MascotStoreState {
  /**
   * Estado base, calculado dos dados pelo motor do Fox (§5.3, `useMascotEngine`, montado uma vez no FoxSlot):
   * alert > worried > sad > celebrate > proud > happy > idle. Sem dados fica em 'idle'.
   */
  derivedState: MascotState;
  /** Frases sobre a situação real (com valores), da mais importante para a menos. Vazio = só o banco genérico. */
  contextTips: string[];
  reaction: { state: MascotState; message: string | null } | null;
  devOverride: MascotState | null;
  tip: MascotTip;
  bubbleOpen: boolean;

  setDerivedState: (state: MascotState) => void;
  /** Troca as frases da situação. Mudou o conteúdo: a próxima dica volta a ser a mais importante. */
  setContextTips: (tips: readonly string[]) => void;
  /** Reação pontual: mostra `state` (e `message`, se houver) por `durationMs` e volta ao estado base. */
  reactTo: (state: MascotState, message?: string, durationMs?: number) => void;
  /** Nova dica para o estado atual (clique, rotação, troca de tela). Sem `force`, não atropela reação com mensagem. */
  nextTip: (options?: { force?: boolean }) => void;
  dismissBubble: () => void;
  /** Só dev: força um estado para ver a frase. `null` desfaz. */
  setDevOverride: (state: MascotState | null) => void;
  /** Acena uma vez por sessão do navegador. */
  greetOnce: () => void;
}

export const DEFAULT_REACTION_MS = 4000;
const GREETED_KEY = 'fng-fox-greeted';

let reactionTimer: ReturnType<typeof setTimeout> | undefined;
let tipCounter = 0;
/** Vezes que `nextTip` rodou desde a última troca das frases da situação. */
let contextTurn = 0;

function makeTip(state: MascotState, previous: string | null, text?: string): MascotTip {
  tipCounter += 1;
  return { text: text ?? pickTip(state, previous), id: tipCounter };
}

function readGreeted(): boolean {
  try {
    return sessionStorage.getItem(GREETED_KEY) === '1';
  } catch {
    return false;
  }
}

function markGreeted(): void {
  try {
    sessionStorage.setItem(GREETED_KEY, '1');
  } catch {
    // Sem sessionStorage (modo privado): acenar de novo é inofensivo
  }
}

export const useMascotStore = create<MascotStoreState>()((set, get) => ({
  derivedState: 'idle',
  contextTips: [],
  reaction: null,
  devOverride: null,
  tip: { text: '', id: 0 },
  bubbleOpen: false,

  setDerivedState: (derivedState) => {
    set({ derivedState });
  },

  setContextTips: (tips) => {
    const current = get().contextTips;
    if (tips.length === current.length && tips.every((t, i) => t === current[i])) return;
    contextTurn = 0;
    set({ contextTips: [...tips] });
  },

  reactTo: (state, message, durationMs = DEFAULT_REACTION_MS) => {
    clearTimeout(reactionTimer);
    set((s) => ({
      reaction: { state, message: message ?? null },
      tip: makeTip(state, s.tip.text, message),
      bubbleOpen: true,
    }));
    reactionTimer = setTimeout(() => {
      set({ reaction: null, bubbleOpen: false });
    }, durationMs);
  },

  nextTip: ({ force = false } = {}) => {
    const s = get();
    if (!force && s.reaction?.message) return;
    const state = resolveMascotState(s);
    // Override de dev e reação pontual mostram a frase do estado, não a da situação
    const context = s.devOverride || s.reaction ? [] : s.contextTips;
    const text = pickMixedTip(state, s.tip.text, context, contextTurn++);
    set({ tip: makeTip(state, s.tip.text, text), bubbleOpen: true });
  },

  dismissBubble: () => {
    set({ bubbleOpen: false });
  },

  setDevOverride: (devOverride) => {
    set((s) => ({
      devOverride,
      tip: makeTip(resolveMascotState({ ...s, devOverride }), s.tip.text),
      bubbleOpen: true,
    }));
  },

  greetOnce: () => {
    if (readGreeted()) return;
    markGreeted();
    get().reactTo('wave', 'Oi! Eu sou o Fox. Vou ficar por aqui de olho nas suas finanças, sem julgamento.', 6000);
  },
}));

/**
 * Hook das telas: estado efetivo do Fox e API de reações pontuais.
 * Ex.: `const { reactTo } = useMascot(); reactTo('proud', 'Investimento cadastrado!')`.
 * Com `mascotEnabled` desligado, `enabled` é false e nada é renderizado.
 */
export function useMascot() {
  const enabled = useUiPreferences((s) => s.mascotEnabled);
  const state = useMascotStore(resolveMascotState);
  const reactTo = useMascotStore((s) => s.reactTo);
  const setDerivedState = useMascotStore((s) => s.setDerivedState);
  return { enabled, state, reactTo, setDerivedState };
}
