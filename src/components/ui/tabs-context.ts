import { createContext, useContext } from 'react';

export interface TabsStateValue {
  value: string;
  /** Prefixo do layoutId do indicador animado (único por instância). */
  indicatorId: string;
}

export const TabsStateContext = createContext<TabsStateValue | null>(null);

export function useTabsState(): TabsStateValue {
  const ctx = useContext(TabsStateContext);
  if (!ctx) throw new Error('Use TabsTrigger dentro de <Tabs>.');
  return ctx;
}
