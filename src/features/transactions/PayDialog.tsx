import { motion } from 'motion/react';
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
} from '@/components/ui';
import { ResponsiveDialogContent } from '@/features/cards/ResponsiveDialogContent';
import { formatBRL } from '@/lib/money';
import { ServiceError } from '@/services/errors';
import { useAccounts } from '@/services/queries';
import { useReducedMotionEffective } from '@/stores/ui-preferences';
import type { Cents } from '@/types/entities';

export interface PayRequest {
  title: string;
  description: string;
  amount: Cents;
  /** Conta sugerida (a prevista no lançamento). */
  accountId?: string | undefined;
  /** "Paguei com" ou "Recebi em". */
  accountLabel: string;
  confirmLabel: string;
  doneLabel: string;
  onConfirm: (accountId: string) => Promise<unknown>;
}

/** Marca como pago/recebido escolhendo a conta e comemora com um check animado. `request` nulo fecha. */
export function PayDialog({
  request,
  onOpenChange,
}: {
  request: PayRequest | null;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={request !== null} onOpenChange={onOpenChange}>
      <ResponsiveDialogContent size="sm">
        {request ? (
          <PayForm
            request={request}
            onDone={() => {
              onOpenChange(false);
            }}
          />
        ) : null}
      </ResponsiveDialogContent>
    </Dialog>
  );
}

const CHECK_MS = 700;

function PayForm({ request, onDone }: { request: PayRequest; onDone: () => void }) {
  const accounts = useAccounts();
  const reduced = useReducedMotionEffective();
  const [accountId, setAccountId] = useState(request.accountId ?? '');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);

  async function submit() {
    if (!accountId) {
      setError('Escolha a conta.');
      return;
    }
    setError(null);
    setPending(true);
    try {
      await request.onConfirm(accountId);
      setDone(true);
      setTimeout(onDone, reduced ? 400 : CHECK_MS);
    } catch (e) {
      setError(e instanceof ServiceError ? e.message : 'Não deu para registrar agora. Tente de novo em instantes.');
    } finally {
      setPending(false);
    }
  }

  if (done) {
    return (
      <div role="status" className="flex flex-col items-center gap-3 py-8 text-center">
        <svg viewBox="0 0 52 52" className="text-success size-20" aria-hidden>
          <motion.circle
            cx="26"
            cy="26"
            r="24"
            fill="none"
            stroke="currentColor"
            strokeWidth="3"
            initial={{ pathLength: reduced ? 1 : 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: reduced ? 0 : 0.3 }}
          />
          <motion.path
            d="M15 27l7 7 15-16"
            fill="none"
            stroke="currentColor"
            strokeWidth="4"
            strokeLinecap="round"
            strokeLinejoin="round"
            initial={{ pathLength: reduced ? 1 : 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: reduced ? 0 : 0.25, delay: reduced ? 0 : 0.25 }}
          />
        </svg>
        <p className="font-display text-lg font-semibold">{request.doneLabel}</p>
      </div>
    );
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
        <DialogTitle>{request.title}</DialogTitle>
        <DialogDescription>{request.description}</DialogDescription>
      </DialogHeader>
      <p className="font-display tabular mt-1 text-3xl font-semibold">{formatBRL(request.amount)}</p>
      <div className="mt-5 grid gap-4">
        <FormField label={request.accountLabel} required error={error ?? undefined}>
          {accounts.isPending ? (
            <Skeleton className="h-10" />
          ) : (
            <Select value={accountId} onValueChange={setAccountId}>
              <SelectTrigger>
                <SelectValue placeholder="Escolha a conta" />
              </SelectTrigger>
              <SelectContent>
                {(accounts.data ?? []).map((a) => (
                  <SelectItem key={a.id} value={a.id}>
                    {a.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </FormField>
      </div>
      <DialogFooter>
        <DialogClose asChild>
          <Button variant="ghost">Cancelar</Button>
        </DialogClose>
        <Button type="submit" loading={pending}>
          {request.confirmLabel}
        </Button>
      </DialogFooter>
    </form>
  );
}
