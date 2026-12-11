import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';

import { subscribeToExternalChanges } from '../index';

/**
 * Mantém as consultas em dia quando OUTRA aba altera os dados: invalida tudo. Monte uma vez, perto da raiz
 * do app (dentro do `QueryClientProvider`).
 */
export function useExternalDataSync(): void {
  const queryClient = useQueryClient();
  useEffect(
    () =>
      subscribeToExternalChanges(() => {
        void queryClient.invalidateQueries();
      }),
    [queryClient],
  );
}
