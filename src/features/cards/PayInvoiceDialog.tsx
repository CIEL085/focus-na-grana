import { useState } from 'react';

import {
  Button,
  Dialog,
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  FormField,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
  toast,
} from '@/components/ui';
import { formatDate, monthLabel, todayISO } from '@/lib/dates';
import { formatBRL } from '@/lib/money';
import { ServiceError, ValidationError, type Invoice } from '@/services';
import { useAccounts, useInvoice, usePayInvoice } from '@/services/queries';
import type { Card } from '@/types/entities';

import { ResponsiveDialogContent } from './ResponsiveDialogContent';

interface PayInvoiceDialogProps {
  card: Card;
  /** Fatura a pagar; `null` fecha o diálogo. */
  invoice: Invoice | null;
  onOpenChange: (open: boolean) => void;
}

/** "Pagar fatura": escolhe a conta de onde o dinheiro sai. Erros do serviço viram texto claro. */
export function PayInvoiceDialog({ card, invoice, onOpenChange }: PayInvoiceDialogProps) {
  return (
    <Dialog open={invoice !== null} onOpenChange={onOpenChange}>
      <ResponsiveDialogContent size="sm">
        {invoice ? (
          <PayForm
            card={card}
            invoice={invoice}
            onDone={() => {
              onOpenChange(false);
            }}
          />
        ) : null}
      </ResponsiveDialogContent>
    </Dialog>
  );
}

function PayForm({ card, invoice, onDone }: { card: Card; invoice: Invoice; onDone: () => void }) {
  const accounts = useAccounts();
  const pay = usePayInvoice();
  const live = useInvoice(card.id, invoice.month);
  const today = todayISO();
  // O valor que a pessoa está confirmando; o serviço recusa se a fatura mudou desde então.
  const [confirmed, setConfirmed] = useState(invoice.total);
  const [changedFrom, setChangedFrom] = useState<number | null>(null);
  const [accountId, setAccountId] = useState('');
  const [date, setDate] = useState(today);
  const [fieldErrors, setFieldErrors] = useState<{ accountId?: string; date?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);

  async function submit() {
    setFormError(null);
    if (!accountId) {
      setFieldErrors({ accountId: 'Escolha a conta de onde o dinheiro vai sair.' });
      return;
    }
    setFieldErrors({});
    try {
      const payment = await pay.mutateAsync({
        cardId: card.id,
        invoiceMonth: invoice.month,
        accountId,
        date,
        expectedAmount: confirmed,
      });
      const account = accounts.data?.find((a) => a.id === accountId);
      toast({
        tone: 'success',
        title: 'Fatura paga!',
        description: `${formatBRL(payment.amount)} saiu de ${account?.name ?? 'sua conta'}.`,
      });
      onDone();
    } catch (error) {
      if (error instanceof ValidationError && error.issues.some((issue) => issue.path === 'expectedAmount')) {
        // A fatura mudou enquanto o diálogo estava aberto: mostra o novo total e pede nova confirmação.
        const fresh = await live.refetch();
        if (fresh.data) {
          setChangedFrom(confirmed);
          setConfirmed(fresh.data.total);
        } else setFormError(error.message);
      } else if (error instanceof ValidationError) {
        const next: { accountId?: string; date?: string } = {};
        for (const issue of error.issues) {
          if (issue.path === 'date' || issue.path === 'accountId') next[issue.path] = issue.message;
          else setFormError(issue.message);
        }
        setFieldErrors(next);
      } else if (error instanceof ServiceError) {
        // ConflictError/NotFoundError já vêm em português claro ("Esta fatura já foi paga." etc.)
        setFormError(error.message);
      } else {
        setFormError('Não deu para registrar o pagamento agora. Tente de novo em instantes.');
      }
    }
  }

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <DialogHeader>
        <DialogTitle>Pagar fatura de {monthLabel(invoice.month)}</DialogTitle>
        <DialogDescription>
          {card.nickname} · vence em {formatDate(invoice.dueDate)}
        </DialogDescription>
      </DialogHeader>
      <p className="font-display tabular text-3xl font-semibold">{formatBRL(confirmed)}</p>
      {changedFrom !== null ? (
        <p role="alert" className="text-warning-text bg-warning/12 rounded-input mt-2 px-3 py-2 text-sm">
          O total mudou de {formatBRL(changedFrom)} para {formatBRL(confirmed)} (entrou ou saiu alguma compra). Confira
          e confirme de novo.
        </p>
      ) : null}

      <div className="mt-5 grid gap-4">
        <FormField label="Pagar com a conta" required error={fieldErrors.accountId}>
          {accounts.isPending ? (
            <Skeleton className="h-10" />
          ) : (
            <Select value={accountId} onValueChange={setAccountId}>
              <SelectTrigger>
                <SelectValue placeholder="Escolha a conta" />
              </SelectTrigger>
              <SelectContent>
                {(accounts.data ?? []).map((account) => (
                  <SelectItem key={account.id} value={account.id}>
                    {account.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </FormField>
        {accounts.isError ? (
          <p role="alert" className="text-danger-text text-sm">
            Não conseguimos carregar suas contas. Feche e abra de novo para tentar outra vez.
          </p>
        ) : null}
        <FormField label="Data do pagamento" description="Entre o fechamento e hoje." required error={fieldErrors.date}>
          <Input
            type="date"
            value={date}
            min={invoice.closingDate}
            max={today}
            onChange={(event) => {
              setDate(event.target.value);
            }}
          />
        </FormField>
        {formError ? (
          <p role="alert" className="text-danger-text bg-danger/12 rounded-input px-3 py-2 text-sm">
            {formError}
          </p>
        ) : null}
      </div>

      <DialogFooter>
        <DialogClose asChild>
          <Button variant="ghost">Cancelar</Button>
        </DialogClose>
        <Button type="submit" loading={pay.isPending || live.isRefetching}>
          {changedFrom !== null ? `Pagar ${formatBRL(confirmed)}` : 'Confirmar pagamento'}
        </Button>
      </DialogFooter>
    </form>
  );
}
