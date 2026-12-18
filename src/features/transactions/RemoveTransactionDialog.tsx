import { useState } from 'react';

import {
  Button,
  Dialog,
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  toast,
} from '@/components/ui';
import { ResponsiveDialogContent } from '@/features/cards/ResponsiveDialogContent';
import { formatBRL } from '@/lib/money';
import { ServiceError } from '@/services/errors';
import { useRemoveTransaction } from '@/services/queries';
import type { Transaction } from '@/types/entities';

/**
 * Excluir lançamento. Parcelado: "só esta parcela" ou "a compra inteira" (o serviço apaga a compra de uma vez;
 * "esta e as próximas" não existe no serviço).
 */
export function RemoveTransactionDialog({
  transaction,
  onOpenChange,
}: {
  transaction: Transaction | null;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={transaction !== null} onOpenChange={onOpenChange}>
      <ResponsiveDialogContent size="sm">
        {transaction ? (
          <RemoveForm
            transaction={transaction}
            onDone={() => {
              onOpenChange(false);
            }}
          />
        ) : null}
      </ResponsiveDialogContent>
    </Dialog>
  );
}

function RemoveForm({ transaction, onDone }: { transaction: Transaction; onDone: () => void }) {
  const remove = useRemoveTransaction();
  const [scope, setScope] = useState<'one' | 'purchase'>('one');
  const [error, setError] = useState<string | null>(null);
  const installment = transaction.purchaseId !== undefined ? transaction.installment : undefined;

  async function confirm() {
    setError(null);
    try {
      await remove.mutateAsync({ id: transaction.id, options: { wholePurchase: scope === 'purchase' } });
      toast({ tone: 'success', title: 'Lançamento excluído', description: transaction.description });
      onDone();
    } catch (e) {
      setError(e instanceof ServiceError ? e.message : 'Não deu para excluir agora. Tente de novo.');
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Excluir “{transaction.description}”?</DialogTitle>
        <DialogDescription>
          {formatBRL(transaction.amount)}. Isso não dá para desfazer, mas você pode lançar de novo quando quiser.
        </DialogDescription>
      </DialogHeader>
      {installment ? (
        <fieldset className="mt-2 flex flex-col gap-2">
          <legend className="mb-1 text-sm font-medium">
            É a parcela {installment.n} de {installment.total}. O que excluir?
          </legend>
          {(
            [
              ['one', 'Só esta parcela'],
              ['purchase', `A compra inteira (${installment.total} parcelas)`],
            ] as const
          ).map(([value, label]) => (
            <label
              key={value}
              className="rounded-input border-border has-[:checked]:border-brand-500 has-[:checked]:bg-brand-500/8 flex cursor-pointer items-center gap-3 border px-3 py-2.5 text-sm"
            >
              <input
                type="radio"
                name="escopo"
                value={value}
                checked={scope === value}
                onChange={() => {
                  setScope(value);
                }}
                className="accent-(--brand-500) size-4"
              />
              {label}
            </label>
          ))}
        </fieldset>
      ) : null}
      {error ? (
        <p role="alert" className="text-danger-text bg-danger/12 rounded-input mt-3 px-3 py-2 text-sm">
          {error}
        </p>
      ) : null}
      <DialogFooter>
        <DialogClose asChild>
          <Button variant="ghost">Cancelar</Button>
        </DialogClose>
        <Button variant="danger" needsConnection loading={remove.isPending} onClick={() => void confirm()}>
          Excluir
        </Button>
      </DialogFooter>
    </>
  );
}
