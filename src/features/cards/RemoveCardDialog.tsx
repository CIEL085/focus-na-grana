import { useState } from 'react';

import {
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  toast,
} from '@/components/ui';
import { ConflictError } from '@/services/errors';
import { useRemoveCard } from '@/services/queries';
import type { Card } from '@/types/entities';

interface RemoveCardDialogProps {
  card: Card | null;
  onOpenChange: (open: boolean) => void;
  onRemoved?: (card: Card) => void;
}

/** Confirmação de remoção. O serviço recusa (ConflictError) cartão com compras ou pagamentos. */
export function RemoveCardDialog({ card, onOpenChange, onRemoved }: RemoveCardDialogProps) {
  const remove = useRemoveCard();
  const [error, setError] = useState<string | null>(null);

  async function confirm() {
    if (!card) return;
    setError(null);
    try {
      await remove.mutateAsync(card.id);
      toast({ title: 'Cartão removido', description: `${card.nickname} saiu da sua lista.` });
      onOpenChange(false);
      onRemoved?.(card);
    } catch (e) {
      setError(
        e instanceof ConflictError
          ? 'Este cartão tem compras ou pagamentos registrados, então removê-lo apagaria seu histórico. Pode deixá-lo aqui sem problema: sem compras novas, ele não pesa em nada.'
          : 'Não deu para remover agora. Tente de novo em instantes.',
      );
    }
  }

  return (
    <Dialog
      open={card !== null}
      onOpenChange={(open) => {
        if (!open) setError(null);
        onOpenChange(open);
      }}
    >
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle>Remover {card?.nickname}?</DialogTitle>
          <DialogDescription>
            O cartão final {card?.last4} sai da sua lista. Só dá para remover cartões sem compras registradas.
          </DialogDescription>
        </DialogHeader>
        {error ? (
          <p role="alert" className="text-danger-text bg-danger/12 rounded-input px-3 py-2 text-sm leading-relaxed">
            {error}
          </p>
        ) : null}
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="ghost">{error ? 'Entendi' : 'Cancelar'}</Button>
          </DialogClose>
          {error ? null : (
            <Button variant="danger" needsConnection loading={remove.isPending} onClick={() => void confirm()}>
              Remover cartão
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
