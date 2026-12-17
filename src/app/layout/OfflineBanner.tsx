import { WifiOff } from 'lucide-react';

import { useOnlineStatus } from '@/components/ui';

/**
 * Aviso discreto de "sem conexão". A região `role="status"` fica sempre no DOM e só o conteúdo aparece:
 * assim o leitor de tela anuncia a mudança. Sem fila offline, os botões de salvar ficam desabilitados.
 */
export function OfflineBanner() {
  const online = useOnlineStatus();
  return (
    <div role="status" aria-live="polite">
      {online ? null : (
        <div className="border-warning/30 bg-warning/12 text-warning-text border-b">
          <p className="mx-auto flex w-full max-w-7xl items-center gap-2 px-[max(1rem,env(safe-area-inset-left))] py-2 text-sm sm:px-6 lg:px-8">
            <WifiOff aria-hidden className="size-4 shrink-0" />
            <span>Sem conexão. Você pode olhar seus dados, mas não dá para salvar até a internet voltar.</span>
          </p>
        </div>
      )}
    </div>
  );
}
