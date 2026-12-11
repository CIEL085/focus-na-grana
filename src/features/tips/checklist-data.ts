import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

export interface Checklist {
  id: string;
  title: string;
  description: string;
  items: readonly { id: string; label: string }[];
}

/** Conteúdo educativo e genérico: passos de organização, nunca indicação de produto. */
export const CHECKLISTS: readonly Checklist[] = [
  {
    id: 'antes-de-investir',
    title: 'Antes de investir',
    description: 'Uma base arrumada deixa qualquer investimento mais tranquilo.',
    items: [
      { id: 'dividas-caras', label: 'Quitei ou renegociei as dívidas com juros altos (rotativo, cheque especial)' },
      { id: 'orcamento', label: 'Sei quanto entra e quanto sai por mês' },
      { id: 'reserva', label: 'Comecei (ou completei) a reserva de emergência' },
      { id: 'objetivo', label: 'Defini o objetivo e o prazo desse dinheiro' },
      { id: 'risco', label: 'Sei quanto de oscilação eu aguento sem perder o sono' },
      { id: 'entendo', label: 'Consigo explicar como o investimento rende, os riscos e quando dá para resgatar' },
      { id: 'custos', label: 'Conferi taxas, impostos e o prazo de resgate' },
    ],
  },
  {
    id: 'organizando-dividas',
    title: 'Organizando as dívidas',
    description: 'Passo a passo para sair do sufoco sem drama.',
    items: [
      { id: 'listar', label: 'Listei todas as dívidas: credor, valor, juros e parcelas' },
      { id: 'mais-caras', label: 'Marquei quais têm os juros mais altos' },
      { id: 'cortes', label: 'Encontrei gastos que dá para pausar enquanto isso' },
      { id: 'negociar', label: 'Procurei os credores para negociar condições melhores' },
      { id: 'prioridade', label: 'Comecei a quitar pelas mais caras, mantendo as outras em dia' },
      { id: 'cartao', label: 'Combinei comigo mesmo não usar o rotativo do cartão' },
    ],
  },
  {
    id: 'montando-reserva',
    title: 'Montando a reserva',
    description: 'Do zero até a reserva completa, no seu ritmo.',
    items: [
      { id: 'despesas', label: 'Calculei quanto gasto por mês com o essencial' },
      { id: 'alvo', label: 'Escolhi o alvo: de 3 a 6 meses dessas despesas' },
      { id: 'separado', label: 'Separei um lugar só para ela, longe do dinheiro do dia a dia' },
      { id: 'liquidez', label: 'Esse lugar tem resgate rápido e baixo risco' },
      { id: 'automatico', label: 'Guardo um valor fixo assim que o dinheiro entra' },
      { id: 'revisar', label: 'Revejo o alvo quando minhas despesas mudam' },
    ],
  },
];

export type ChecklistProgress = Record<string, string[]>;

/** Marca ou desmarca um item sem repetir id. */
export function toggleItem(
  progress: ChecklistProgress,
  listId: string,
  itemId: string,
  done: boolean,
): ChecklistProgress {
  const current = progress[listId] ?? [];
  const next = done ? [...new Set([...current, itemId])] : current.filter((id) => id !== itemId);
  return { ...progress, [listId]: next };
}

/** Itens feitos que ainda existem na lista (um item removido do conteúdo não conta). */
export function doneCount(list: Checklist, progress: ChecklistProgress): number {
  const done = progress[list.id] ?? [];
  return list.items.filter((i) => done.includes(i.id)).length;
}

/** Lê o que estava salvo descartando formatos inválidos. */
export function sanitizeChecklistProgress(persisted: unknown): ChecklistProgress {
  if (typeof persisted !== 'object' || persisted === null) return {};
  const raw = (persisted as { progress?: unknown }).progress;
  if (typeof raw !== 'object' || raw === null) return {};
  const result: ChecklistProgress = {};
  for (const [key, value] of Object.entries(raw)) {
    if (Array.isArray(value)) result[key] = value.filter((v): v is string => typeof v === 'string');
  }
  return result;
}

interface ChecklistState {
  progress: ChecklistProgress;
  setItem: (listId: string, itemId: string, done: boolean) => void;
  reset: (listId: string) => void;
}

/** Progresso dos checklists, salvo no localStorage do navegador. */
export const useChecklistProgress = create<ChecklistState>()(
  persist(
    (set) => ({
      progress: {},
      setItem: (listId, itemId, done) => {
        set((s) => ({ progress: toggleItem(s.progress, listId, itemId, done) }));
      },
      reset: (listId) => {
        set((s) => ({ progress: { ...s.progress, [listId]: [] } }));
      },
    }),
    {
      name: 'fng-tips-checklists',
      version: 1,
      storage: createJSONStorage(() => localStorage),
      partialize: ({ progress }) => ({ progress }),
      merge: (persisted, current) => ({ ...current, progress: sanitizeChecklistProgress(persisted) }),
    },
  ),
);
