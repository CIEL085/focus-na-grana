import { useEffect, useState } from 'react';

import { useAccounts, useCards } from '@/services/queries';
import { useMascot } from '@/stores/mascot';

import { LocalImportDialog } from './LocalImportDialog';
import { detectLocalData, dismissOffer, isOfferDismissed, type LocalData } from '@/services/local-data';

/**
 * Convite automático (só no modo api, montado no layout): se este navegador tem dados da Fase 1 e a conta ainda está
 * vazia, o Fox oferece enviar. Aparece uma vez; "agora não" fica lembrado (o botão das Configurações continua).
 */
export function LocalImportOffer() {
  const accounts = useAccounts({ includeArchived: true });
  const cards = useCards();
  const { reactTo } = useMascot();
  const [found] = useState<LocalData | null>(() => (isOfferDismissed() ? null : detectLocalData()));
  const [open, setOpen] = useState(false);
  const [asked, setAsked] = useState(false);

  const accountIsEmpty = accounts.data?.length === 0 && cards.data?.length === 0;
  useEffect(() => {
    if (found === null || asked || !accountIsEmpty) return;
    const timer = setTimeout(() => {
      setAsked(true);
      setOpen(true);
      reactTo('wave', 'Achei dados salvos neste navegador. Quer enviar para a sua conta?', 6000);
    }, 1500);
    return () => {
      clearTimeout(timer);
    };
  }, [found, asked, accountIsEmpty, reactTo]);

  const dismissOfferNow = () => {
    dismissOffer();
  };
  if (found === null) return null;
  return <LocalImportDialog open={open} onOpenChange={setOpen} found={found} onDismiss={dismissOfferNow} />;
}
