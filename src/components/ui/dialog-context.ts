import { createContext, useContext } from 'react';

export interface DialogStateValue {
  open: boolean;
  setOpen: (open: boolean) => void;
}

/** Estado aberto/fechado compartilhado entre Dialog, Drawer e BottomSheet (para animar a saída). */
export const DialogStateContext = createContext<DialogStateValue | null>(null);

export function useDialogState(): DialogStateValue {
  const ctx = useContext(DialogStateContext);
  if (!ctx) throw new Error('Use o conteúdo dentro de <Dialog>, <Drawer> ou <BottomSheet>.');
  return ctx;
}
