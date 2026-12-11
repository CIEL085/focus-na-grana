import type { ReactNode } from 'react';
import { create } from 'zustand';

export type ToastTone = 'default' | 'success' | 'danger' | 'warning' | 'info';

export interface ToastInput {
  title: ReactNode;
  description?: ReactNode;
  tone?: ToastTone;
  /** Em ms. Padrão 5000. */
  duration?: number;
  /** Ação curta (ex.: "Desfazer"). `altText` descreve a ação para leitores de tela. */
  action?: { label: string; altText: string; onClick: () => void };
}

export interface ToastItem extends ToastInput {
  id: string;
  tone: ToastTone;
}

interface ToastStore {
  toasts: ToastItem[];
  add: (toast: ToastItem) => void;
  dismiss: (id: string) => void;
}

const MAX_VISIBLE = 3;

const useToastStore = create<ToastStore>()((set) => ({
  toasts: [],
  add: (item) => {
    set((s) => ({ toasts: [...s.toasts, item].slice(-MAX_VISIBLE) }));
  },
  dismiss: (id) => {
    set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
  },
}));

/** Mostra um toast de qualquer lugar (inclusive fora de componentes). Devolve o id. */
export function toast(input: ToastInput): string {
  const id = crypto.randomUUID();
  useToastStore.getState().add({ ...input, id, tone: input.tone ?? 'default' });
  return id;
}

export function dismissToast(id: string): void {
  useToastStore.getState().dismiss(id);
}

export function useToast() {
  const toasts = useToastStore((s) => s.toasts);
  return { toasts, toast, dismiss: dismissToast };
}
