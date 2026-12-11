import { useState } from 'react';
import { Controller, useForm, type FieldErrors, type Resolver } from 'react-hook-form';

import {
  Button,
  cn,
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
  Switch,
  toast,
} from '@/components/ui';
import { ResponsiveDialogContent } from '@/features/cards/ResponsiveDialogContent';
import { EntityIcon } from '@/features/transactions/EntityIcon';
import { todayISO } from '@/lib/dates';
import { formatBRL, parseBRL } from '@/lib/money';
import { ServiceError, ValidationError } from '@/services/errors';
import { useAdjustBalance, useCreateAccount, useTransfer, useUpdateAccount } from '@/services/queries';
import type { AccountWithBalance } from '@/services/types';
import type { Account, AccountType } from '@/types/entities';

import {
  ACCOUNT_ICONS,
  ACCOUNT_TYPE_LABEL,
  accountToFormValues,
  validateAccountForm,
  type AccountFormValues,
} from './wallet-view';

/** Mensagem clara para qualquer erro do serviço (os do mock já vêm em português). */
const messageOf = (error: unknown) =>
  error instanceof ServiceError ? error.message : 'Não deu para salvar agora. Tente de novo em instantes.';

function ErrorBox({ message }: { message: string | null }) {
  return message ? (
    <p role="alert" className="text-danger-text bg-danger/12 rounded-input px-3 py-2 text-sm">
      {message}
    </p>
  ) : null;
}

// ------------------------------------------------------------------ conta

/** Cor padrão de conta nova: o laranja da marca, lido do token (nada de hex no componente). */
const brandColor = () => getComputedStyle(document.documentElement).getPropertyValue('--brand-500').trim();

const accountResolver: Resolver<AccountFormValues> = (values) => {
  const result = validateAccountForm(values);
  if (result.ok) return { values, errors: {} };
  const errors = Object.fromEntries(
    Object.entries(result.errors).map(([key, message]) => [key, { type: 'validation', message }]),
  ) as FieldErrors<AccountFormValues>;
  return { values: {}, errors };
};

/** Cadastro/edição de conta. `account` nulo = fechado; `'new'` = cadastro. */
export function AccountFormDialog({
  account,
  onOpenChange,
}: {
  account: Account | 'new' | null;
  onOpenChange: (open: boolean) => void;
}) {
  const editing = account !== null && account !== 'new' ? account : undefined;
  return (
    <Dialog open={account !== null} onOpenChange={onOpenChange}>
      <ResponsiveDialogContent size="md">
        <DialogHeader>
          <DialogTitle>{editing ? `Editar ${editing.name}` : 'Nova conta'}</DialogTitle>
          <DialogDescription>Conta do banco, poupança, dinheiro em espécie ou vale.</DialogDescription>
        </DialogHeader>
        {account !== null ? (
          <AccountForm
            key={editing?.id ?? 'new'}
            account={editing}
            onSaved={() => {
              onOpenChange(false);
            }}
          />
        ) : null}
      </ResponsiveDialogContent>
    </Dialog>
  );
}

function AccountForm({ account, onSaved }: { account: Account | undefined; onSaved: () => void }) {
  const create = useCreateAccount();
  const update = useUpdateAccount();
  const [formError, setFormError] = useState<string | null>(null);
  const defaults: AccountFormValues = account
    ? accountToFormValues(account)
    : {
        name: '',
        type: 'checking',
        institution: '',
        initialBalance: '',
        color: brandColor(),
        icon: 'Landmark',
        includeInWallet: true,
      };
  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<AccountFormValues>({ defaultValues: defaults, resolver: accountResolver });

  async function onSubmit(form: AccountFormValues) {
    const result = validateAccountForm(form);
    if (!result.ok) return;
    setFormError(null);
    try {
      if (account) await update.mutateAsync({ id: account.id, patch: result.input });
      else await create.mutateAsync(result.input);
      toast({ tone: 'success', title: account ? 'Conta atualizada' : 'Conta criada!', description: form.name });
      onSaved();
    } catch (error) {
      if (error instanceof ValidationError) {
        for (const issue of error.issues) {
          if (issue.path in defaults) setError(issue.path as keyof AccountFormValues, { message: issue.message });
          else setFormError(issue.message);
        }
      } else setFormError(messageOf(error));
    }
  }

  return (
    <form noValidate onSubmit={(event) => void handleSubmit(onSubmit)(event)} className="grid gap-4">
      <FormField label="Nome" required error={errors.name?.message}>
        <Input autoComplete="off" placeholder="Ex.: Conta corrente" {...register('name')} />
      </FormField>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Tipo" required>
          <Controller
            control={control}
            name="type"
            render={({ field }) => (
              <Select value={field.value} onValueChange={field.onChange}>
                <SelectTrigger onBlur={field.onBlur}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(ACCOUNT_TYPE_LABEL) as AccountType[]).map((t) => (
                    <SelectItem key={t} value={t}>
                      {ACCOUNT_TYPE_LABEL[t]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          />
        </FormField>
        <FormField label="Instituição" error={errors.institution?.message}>
          <Input autoComplete="off" placeholder="Ex.: Banco Aurora" {...register('institution')} />
        </FormField>
      </div>
      <FormField
        label="Saldo inicial"
        description={
          account
            ? 'Mudar o saldo inicial recalcula todo o histórico. Para acertar o saldo de hoje, use "Ajustar saldo".'
            : 'Quanto tinha nela quando começou a usar o app.'
        }
        error={errors.initialBalance?.message}
      >
        <Input
          inputMode="decimal"
          leading="R$"
          placeholder="0,00"
          className="tabular"
          {...register('initialBalance')}
        />
      </FormField>
      <div className="grid gap-4 sm:grid-cols-[auto_minmax(0,1fr)]">
        <FormField label="Cor" error={errors.color?.message}>
          <Input type="color" className="h-10 w-16 cursor-pointer p-1" {...register('color')} />
        </FormField>
        <Controller
          control={control}
          name="icon"
          render={({ field }) => (
            <fieldset>
              <legend className="mb-2 text-sm font-medium">Ícone</legend>
              <div className="flex flex-wrap gap-2">
                {ACCOUNT_ICONS.map(([icon, label]) => (
                  <label key={icon} className="cursor-pointer" title={label}>
                    <input
                      type="radio"
                      name={field.name}
                      value={icon}
                      checked={field.value === icon}
                      onChange={() => {
                        field.onChange(icon);
                      }}
                      className="peer sr-only"
                      aria-label={label}
                    />
                    <span
                      className={cn(
                        'rounded-input border-border flex size-10 items-center justify-center border',
                        'peer-checked:border-brand-500 peer-checked:bg-brand-500/10 peer-focus-visible:ring-brand-500/60 peer-focus-visible:ring-3',
                      )}
                    >
                      <EntityIcon icon={icon} color="var(--text-primary)" size="sm" />
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
          )}
        />
      </div>
      <Controller
        control={control}
        name="includeInWallet"
        render={({ field }) => (
          <label className="flex items-center justify-between gap-4 text-sm">
            <span>
              <span className="font-medium">Entra no total da carteira</span>
              <span className="text-muted block text-xs">
                Desligue para contas que você não quer somar (ex.: conta conjunta).
              </span>
            </span>
            <Switch checked={field.value} onCheckedChange={field.onChange} />
          </label>
        )}
      />
      <ErrorBox message={formError} />
      <DialogFooter>
        <DialogClose asChild>
          <Button variant="ghost">Cancelar</Button>
        </DialogClose>
        <Button type="submit" loading={create.isPending || update.isPending}>
          {account ? 'Salvar alterações' : 'Criar conta'}
        </Button>
      </DialogFooter>
    </form>
  );
}

// ------------------------------------------------------------- ajuste de saldo

/** "Conferi o app do banco e está R$ X": o serviço registra a diferença. */
export function AdjustBalanceDialog({
  account,
  onOpenChange,
}: {
  account: AccountWithBalance | null;
  onOpenChange: (open: boolean) => void;
}) {
  const adjust = useAdjustBalance();
  const [value, setValue] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    if (!account) return;
    const cents = parseBRL(value);
    if (cents === null) {
      setError('Informe o saldo em reais, ex.: 1.250,00.');
      return;
    }
    setError(null);
    try {
      const adj = await adjust.mutateAsync({ accountId: account.id, actualBalance: cents, note });
      toast({
        tone: 'success',
        title: 'Saldo ajustado',
        description: `${account.name}: ${adj.amount > 0 ? '+' : '−'}${formatBRL(Math.abs(adj.amount))} de diferença registrada.`,
      });
      onOpenChange(false);
    } catch (e) {
      setError(messageOf(e));
    }
  }

  return (
    <Dialog
      open={account !== null}
      onOpenChange={(open) => {
        setValue('');
        setNote('');
        setError(null);
        onOpenChange(open);
      }}
    >
      <ResponsiveDialogContent size="sm">
        {account ? (
          <form
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              void submit();
            }}
            className="grid gap-4"
          >
            <DialogHeader>
              <DialogTitle>Ajustar saldo de {account.name}</DialogTitle>
              <DialogDescription>
                Aqui está {formatBRL(account.balance)}. Conferiu no app do banco e é outro valor? Informe o saldo real.
              </DialogDescription>
            </DialogHeader>
            <FormField label="Saldo real hoje" required error={error ?? undefined}>
              <Input
                inputMode="decimal"
                leading="R$"
                placeholder="0,00"
                className="tabular"
                autoFocus
                value={value}
                onChange={(event) => {
                  setValue(event.target.value);
                }}
              />
            </FormField>
            <FormField label="Observação">
              <Input
                maxLength={200}
                placeholder="Ex.: tarifa que não lancei"
                value={note}
                onChange={(event) => {
                  setNote(event.target.value);
                }}
              />
            </FormField>
            <DialogFooter>
              <DialogClose asChild>
                <Button variant="ghost">Cancelar</Button>
              </DialogClose>
              <Button type="submit" loading={adjust.isPending}>
                Ajustar
              </Button>
            </DialogFooter>
          </form>
        ) : null}
      </ResponsiveDialogContent>
    </Dialog>
  );
}

// ----------------------------------------------------------------- transferência

export function TransferDialog({
  open,
  onOpenChange,
  accounts,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  accounts: AccountWithBalance[];
}) {
  const transfer = useTransfer();
  const today = todayISO();
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(today);
  const [errors, setErrors] = useState<Partial<Record<'fromAccountId' | 'toAccountId' | 'amount' | 'date', string>>>(
    {},
  );
  const [formError, setFormError] = useState<string | null>(null);

  const reset = () => {
    setFrom('');
    setTo('');
    setAmount('');
    setDate(todayISO());
    setErrors({});
    setFormError(null);
  };

  async function submit() {
    const cents = parseBRL(amount);
    const next: typeof errors = {};
    if (!from) next.fromAccountId = 'De qual conta sai?';
    if (!to) next.toAccountId = 'Para qual conta vai?';
    if (cents === null || cents <= 0) next.amount = 'Informe um valor maior que zero, ex.: 200,00.';
    setErrors(next);
    setFormError(null);
    if (Object.keys(next).length > 0 || cents === null) return;
    try {
      await transfer.mutateAsync({ fromAccountId: from, toAccountId: to, amount: cents, date });
      const names = (id: string) => accounts.find((a) => a.id === id)?.name ?? 'conta';
      toast({
        tone: 'success',
        title: 'Transferência feita',
        description: `${formatBRL(cents)} de ${names(from)} para ${names(to)}.`,
      });
      reset();
      onOpenChange(false);
    } catch (e) {
      if (e instanceof ValidationError) {
        const byField: typeof errors = {};
        for (const issue of e.issues) {
          if (
            issue.path === 'fromAccountId' ||
            issue.path === 'toAccountId' ||
            issue.path === 'amount' ||
            issue.path === 'date'
          )
            byField[issue.path] = issue.message;
          else setFormError(issue.message);
        }
        setErrors(byField);
      } else setFormError(messageOf(e));
    }
  }

  const accountSelect = (value: string, onChange: (v: string) => void, placeholder: string) => (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {accounts.map((a) => (
          <SelectItem key={a.id} value={a.id}>
            {a.name} · {formatBRL(a.balance)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) reset();
        onOpenChange(next);
      }}
    >
      <ResponsiveDialogContent size="sm">
        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
          className="grid gap-4"
        >
          <DialogHeader>
            <DialogTitle>Transferir entre contas</DialogTitle>
            <DialogDescription>Não conta como gasto nem como ganho: o dinheiro só muda de lugar.</DialogDescription>
          </DialogHeader>
          <FormField label="De" required error={errors.fromAccountId}>
            {accountSelect(from, setFrom, 'Conta de origem')}
          </FormField>
          <FormField label="Para" required error={errors.toAccountId}>
            {accountSelect(to, setTo, 'Conta de destino')}
          </FormField>
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Valor" required error={errors.amount}>
              <Input
                inputMode="decimal"
                leading="R$"
                placeholder="0,00"
                className="tabular"
                value={amount}
                onChange={(event) => {
                  setAmount(event.target.value);
                }}
              />
            </FormField>
            <FormField label="Data" required error={errors.date}>
              <Input
                type="date"
                value={date}
                max={today}
                onChange={(event) => {
                  setDate(event.target.value);
                }}
              />
            </FormField>
          </div>
          <ErrorBox message={formError} />
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="ghost">Cancelar</Button>
            </DialogClose>
            <Button type="submit" loading={transfer.isPending}>
              Transferir
            </Button>
          </DialogFooter>
        </form>
      </ResponsiveDialogContent>
    </Dialog>
  );
}
