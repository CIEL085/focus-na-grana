import { Dialog, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui';
import { ResponsiveDialogContent } from '@/features/cards/ResponsiveDialogContent';
import type { Transaction, TransactionKind } from '@/types/entities';

import { TransactionForm } from './TransactionForm';
import { KIND_LABEL } from './transaction-view';

interface TransactionFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Tipo inicial do cadastro (a tela que abriu). */
  kind?: TransactionKind;
  /** Lançamento rápido: deixa escolher Gasto / Conta fixa / Ganho. */
  allowKindChange?: boolean;
  /** Com lançamento: edição. */
  transaction?: Transaction | undefined;
}

/** Título de criação com a concordância certa ("Nova conta fixa"). */
const NEW_TITLE: Record<TransactionKind, string> = {
  variable: 'Novo gasto',
  fixed: 'Nova conta fixa',
  income: 'Novo ganho',
};

/** Dialog no desktop, BottomSheet no celular, com o formulário único de lançamento. */
export function TransactionFormDialog({
  open,
  onOpenChange,
  kind = 'variable',
  allowKindChange = false,
  transaction,
}: TransactionFormDialogProps) {
  const title = transaction
    ? `Editar ${KIND_LABEL[transaction.kind].toLowerCase()}`
    : allowKindChange
      ? 'Novo lançamento'
      : NEW_TITLE[kind];
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <ResponsiveDialogContent size="lg">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {transaction?.installment
              ? `Parcela ${transaction.installment.n} de ${transaction.installment.total}: o valor muda só nesta; data, descrição, categoria e tags valem para a compra inteira.`
              : 'Valor, categoria e de onde saiu (ou entrou) o dinheiro.'}
          </DialogDescription>
        </DialogHeader>
        {open ? (
          <TransactionForm
            key={transaction?.id ?? kind}
            kind={kind}
            allowKindChange={allowKindChange}
            transaction={transaction}
            onSaved={() => {
              onOpenChange(false);
            }}
          />
        ) : null}
      </ResponsiveDialogContent>
    </Dialog>
  );
}
