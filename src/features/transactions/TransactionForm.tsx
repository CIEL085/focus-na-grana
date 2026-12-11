import { useState } from 'react';
import { Controller, useForm, useWatch, type FieldErrors, type Resolver } from 'react-hook-form';

import {
  Button,
  DialogClose,
  DialogFooter,
  FormField,
  Input,
  SegmentedControl,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
  Switch,
  toast,
  type SegmentedOption,
} from '@/components/ui';
import { LimitUsage } from '@/features/cards/card-bits';
import { formatDate, monthLabel, todayISO } from '@/lib/dates';
import { formatBRL, parseBRL } from '@/lib/money';
import { ServiceError, ValidationError } from '@/services/errors';
import {
  useAccounts,
  useCardUsage,
  useCategories,
  useCreateTransactions,
  useUpdateTransaction,
} from '@/services/queries';
import { useMascot } from '@/stores/mascot';
import type { PaymentMethod, Transaction, TransactionKind } from '@/types/entities';

import { EntityIcon } from './EntityIcon';
import { TagPicker } from './TagPicker';
import {
  editedInstallmentPlan,
  emptyTransactionForm,
  expandRecurrence,
  installmentPlan,
  transactionPatch,
  transactionToFormValues,
  validateTransactionForm,
  type Repeat,
  type TransactionFormValues,
} from './transaction-form';
import { KIND_LABEL, PAYMENT_LABEL } from './transaction-view';

interface TransactionFormProps {
  /** Tipo inicial no cadastro. Na edição vale o do lançamento. */
  kind?: TransactionKind;
  /** Mostra a escolha Gasto / Conta fixa / Ganho (lançamento rápido). */
  allowKindChange?: boolean;
  transaction?: Transaction | undefined;
  onSaved: () => void;
}

const KIND_OPTIONS: SegmentedOption<TransactionKind>[] = [
  { value: 'variable', label: KIND_LABEL.variable },
  { value: 'fixed', label: KIND_LABEL.fixed },
  { value: 'income', label: KIND_LABEL.income },
];

const REPEAT_LABEL: Record<Repeat, string> = { none: 'Não repete', monthly: 'Todo mês', yearly: 'Todo ano' };
const NONE = 'nenhuma';

const resolver =
  (mode: 'create' | 'edit'): Resolver<TransactionFormValues> =>
  (values) => {
    const result = validateTransactionForm(values, mode);
    if (result.ok) return { values, errors: {} };
    const errors = Object.fromEntries(
      Object.entries(result.errors).map(([key, message]) => [key, { type: 'validation', message }]),
    ) as FieldErrors<TransactionFormValues>;
    return { values: {}, errors };
  };

/** Formulário único de lançamento (gasto, conta fixa, ganho), usado no lançamento rápido e nas telas. */
export function TransactionForm({
  kind = 'variable',
  allowKindChange = false,
  transaction,
  onSaved,
}: TransactionFormProps) {
  const mode = transaction ? 'edit' : 'create';
  const today = todayISO();
  const create = useCreateTransactions();
  const update = useUpdateTransaction();
  const categories = useCategories();
  const accounts = useAccounts();
  const cards = useCardUsage();
  const { reactTo } = useMascot();
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const defaults = transaction ? transactionToFormValues(transaction) : emptyTransactionForm(kind, today);
  const {
    register,
    control,
    handleSubmit,
    setError,
    setValue,
    formState: { errors },
  } = useForm<TransactionFormValues>({ defaultValues: defaults, resolver: resolver(mode) });
  const values: TransactionFormValues = { ...defaults, ...useWatch({ control }) };

  const isIncome = values.kind === 'income';
  const isCredit = values.paymentMethod === 'credit';
  const categoryList = (categories.data ?? []).filter((c) => (isIncome ? c.kind === 'income' : c.kind === 'expense'));
  const category = categoryList.find((c) => c.id === values.categoryId);
  const selectedCard = cards.data?.find((u) => u.card.id === values.cardId);
  const amount = parseBRL(values.amount);
  const count = Number(values.installments) || 1;
  const plan =
    !isCredit || !selectedCard || amount === null
      ? []
      : transaction
        ? editedInstallmentPlan(transaction, amount, values.date, values.cardId, selectedCard.card)
        : installmentPlan(amount, count, values.date, selectedCard.card);

  // Na edição não dá para trocar entre crédito e o resto (o serviço pede excluir e lançar de novo).
  const methodOptions: SegmentedOption<PaymentMethod>[] = (['pix', 'debit', 'cash', 'credit'] as const)
    .filter((m) => !(isIncome && m === 'credit'))
    .filter((m) => mode === 'create' || (m === 'credit') === (transaction?.paymentMethod === 'credit'))
    .map((m) => ({ value: m, label: isIncome && m === 'debit' ? 'Transferência' : PAYMENT_LABEL[m] }));

  async function onSubmit(form: TransactionFormValues) {
    const result = validateTransactionForm(form, mode);
    if (!result.ok) return;
    setFormError(null);
    setSaving(true);
    try {
      if (transaction) {
        // Na edição o formulário nunca manda `installments` (parcelamento só vale no cadastro).
        await update.mutateAsync({ id: transaction.id, patch: transactionPatch(result.input) });
        toast({ tone: 'success', title: 'Lançamento atualizado', description: form.description });
      } else {
        const all = expandRecurrence(result.input, result.repeat, result.repeatUntil);
        // Tudo de uma vez: se uma ocorrência falhar, nenhuma é gravada (reenviar não duplica).
        await create.mutateAsync(all);
        toast({
          tone: 'success',
          title: isIncome ? 'Ganho lançado!' : 'Lançamento salvo!',
          description:
            all.length > 1
              ? `${form.description}: lançado para os próximos ${all.length} meses.`
              : `${form.description} · ${formatBRL(result.input.amount)}`,
        });
        if (isIncome && form.paid) reactTo('happy', 'Entrou dinheiro! Bom demais ver a carteira crescer.');
      }
      onSaved();
    } catch (error) {
      if (error instanceof ValidationError) {
        for (const issue of error.issues) {
          if (issue.path in defaults) setError(issue.path as keyof TransactionFormValues, { message: issue.message });
          else setFormError(issue.message);
        }
      } else {
        setFormError(error instanceof ServiceError ? error.message : 'Não deu para salvar agora. Tente de novo.');
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <form noValidate onSubmit={(event) => void handleSubmit(onSubmit)(event)} className="grid gap-4">
      {allowKindChange && mode === 'create' ? (
        <SegmentedControl
          label="Tipo de lançamento"
          options={KIND_OPTIONS}
          value={values.kind}
          onValueChange={(next) => {
            const fresh = emptyTransactionForm(next, today);
            setValue('kind', next);
            setValue('categoryId', '');
            setValue('tagIds', []);
            setValue('paid', fresh.paid);
            setValue('repeat', fresh.repeat);
            if (next === 'income' && values.paymentMethod === 'credit') setValue('paymentMethod', 'pix');
          }}
          className="w-full [&>*]:flex-1"
        />
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Valor" required error={errors.amount?.message}>
          <Input
            inputMode="decimal"
            autoComplete="off"
            leading="R$"
            placeholder="0,00"
            className="tabular text-lg"
            autoFocus={mode === 'create'}
            {...register('amount')}
          />
        </FormField>
        <FormField label="Data" required error={errors.date?.message}>
          <Input type="date" {...register('date')} />
        </FormField>
      </div>

      <FormField label="Descrição" required error={errors.description?.message}>
        <Input
          autoComplete="off"
          maxLength={120}
          placeholder={isIncome ? 'Ex.: Salário, freela do site' : 'Ex.: Mercado da semana'}
          {...register('description')}
        />
      </FormField>

      <FormField label="Categoria" required error={errors.categoryId?.message}>
        {categories.isPending ? (
          <Skeleton className="h-10" />
        ) : (
          <Controller
            control={control}
            name="categoryId"
            render={({ field }) => (
              <Select value={field.value} onValueChange={field.onChange}>
                <SelectTrigger onBlur={field.onBlur}>
                  <SelectValue placeholder="Escolha a categoria" />
                </SelectTrigger>
                <SelectContent>
                  {categoryList.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      <span className="flex items-center gap-2">
                        <EntityIcon icon={c.icon} color={c.color} size="sm" />
                        {c.name}
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          />
        )}
      </FormField>

      <Controller
        control={control}
        name="tagIds"
        render={({ field }) => <TagPicker value={field.value} onChange={field.onChange} category={category} />}
      />

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-medium">{isIncome ? 'Como entrou' : 'Forma de pagamento'}</legend>
        <SegmentedControl
          label={isIncome ? 'Como entrou' : 'Forma de pagamento'}
          options={methodOptions}
          value={values.paymentMethod}
          onValueChange={(next) => {
            setValue('paymentMethod', next);
            if (next === 'cash' && values.accountId === '') {
              const cash = accounts.data?.find((a) => a.type === 'cash');
              if (cash) setValue('accountId', cash.id);
            }
          }}
          className="w-full [&>*]:flex-1"
        />
      </fieldset>

      {isCredit ? (
        <>
          <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_8rem]">
            <FormField label="Cartão" required error={errors.cardId?.message}>
              {cards.isPending ? (
                <Skeleton className="h-10" />
              ) : (
                <Controller
                  control={control}
                  name="cardId"
                  render={({ field }) => (
                    <Select value={field.value} onValueChange={field.onChange}>
                      <SelectTrigger onBlur={field.onBlur}>
                        <SelectValue
                          placeholder={cards.data?.length ? 'Escolha o cartão' : 'Nenhum cartão cadastrado'}
                        />
                      </SelectTrigger>
                      <SelectContent>
                        {(cards.data ?? []).map(({ card }) => (
                          <SelectItem key={card.id} value={card.id}>
                            {card.nickname} · final {card.last4}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                />
              )}
            </FormField>
            {mode === 'create' ? (
              <FormField label="Parcelas" error={errors.installments?.message}>
                <Input
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={2}
                  trailing="x"
                  {...register('installments')}
                />
              </FormField>
            ) : null}
          </div>
          {selectedCard ? <LimitUsage usage={selectedCard} compact /> : null}
          {plan.length > 1 ? (
            <div className="rounded-input bg-primary/4 border-border border px-3 py-2">
              <p className="text-muted mb-1 text-xs font-medium">Onde cada parcela cai</p>
              <ol className="max-h-40 overflow-y-auto text-sm">
                {plan.map((p) => (
                  <li key={p.n} className="flex justify-between gap-3 py-0.5">
                    <span>
                      {p.n}ª · fatura de {monthLabel(p.invoiceMonth)}
                      <span className="text-muted"> (vence {formatDate(p.dueDate, 'dd/MM')})</span>
                    </span>
                    <span className="tabular font-medium">{formatBRL(p.amount)}</span>
                  </li>
                ))}
              </ol>
            </div>
          ) : plan.length === 1 && plan[0] ? (
            <p className="text-muted text-xs">
              Entra na fatura de {monthLabel(plan[0].invoiceMonth)}, que vence em {formatDate(plan[0].dueDate)}.
            </p>
          ) : null}
        </>
      ) : (
        <div className="grid items-start gap-4 sm:grid-cols-[minmax(0,1fr)_auto]">
          <FormField
            label={isIncome ? 'Conta que recebe' : 'Conta'}
            required={values.paid}
            error={errors.accountId?.message}
          >
            {accounts.isPending ? (
              <Skeleton className="h-10" />
            ) : (
              <Controller
                control={control}
                name="accountId"
                render={({ field }) => (
                  <Select
                    value={field.value === '' ? NONE : field.value}
                    onValueChange={(next) => {
                      field.onChange(next === NONE ? '' : next);
                    }}
                  >
                    <SelectTrigger onBlur={field.onBlur}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NONE}>Escolho quando pagar</SelectItem>
                      {(accounts.data ?? []).map((a) => (
                        <SelectItem key={a.id} value={a.id}>
                          {a.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            )}
          </FormField>
          <FormField label={isIncome ? 'Já recebi' : 'Já paguei'} className="sm:items-end">
            <Controller
              control={control}
              name="paid"
              render={({ field }) => <Switch checked={field.value} onCheckedChange={field.onChange} className="mt-2" />}
            />
          </FormField>
        </div>
      )}

      {mode === 'create' ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="Repetir" description="Lança os próximos meses como previstos.">
            <Controller
              control={control}
              name="repeat"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger onBlur={field.onBlur}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(Object.keys(REPEAT_LABEL) as Repeat[]).map((r) => (
                      <SelectItem key={r} value={r}>
                        {REPEAT_LABEL[r]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
          </FormField>
          {values.repeat === 'monthly' ? (
            <FormField
              label="Até (opcional)"
              description="Sem data: os próximos 12 meses."
              error={errors.repeatUntil?.message}
            >
              <Input type="date" min={values.date} {...register('repeatUntil')} />
            </FormField>
          ) : null}
        </div>
      ) : null}

      {formError ? (
        <p role="alert" className="text-danger-text bg-danger/12 rounded-input px-3 py-2 text-sm">
          {formError}
        </p>
      ) : null}

      <DialogFooter>
        <DialogClose asChild>
          <Button variant="ghost">Cancelar</Button>
        </DialogClose>
        <Button type="submit" loading={saving}>
          {mode === 'edit' ? 'Salvar alterações' : 'Lançar'}
        </Button>
      </DialogFooter>
    </form>
  );
}
