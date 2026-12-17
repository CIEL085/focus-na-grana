import { useSyncExternalStore } from 'react';

function subscribe(onChange: () => void): () => void {
  window.addEventListener('online', onChange);
  window.addEventListener('offline', onChange);
  return () => {
    window.removeEventListener('online', onChange);
    window.removeEventListener('offline', onChange);
  };
}

/** `navigator.onLine` só diz com certeza quando NÃO há rede; sem a API, supomos que há. */
export const getOnlineSnapshot = (): boolean =>
  typeof navigator === 'undefined' || (navigator as Partial<Navigator>).onLine !== false;

/**
 * Se o navegador está online (eventos `online`/`offline` + `navigator.onLine`). Serve para avisar
 * "sem conexão" e travar os botões de salvar: a Fase 2 não tem fila offline, a alteração não seria salva.
 */
export function useOnlineStatus(): boolean {
  return useSyncExternalStore(subscribe, getOnlineSnapshot, () => true);
}
