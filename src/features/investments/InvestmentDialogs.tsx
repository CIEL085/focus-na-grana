import { useState } from 'react';
import { Controller, useForm, useWatch, type FieldErrors, type Resolver } from 'react-hook-form';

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
  toast,
} from '@/components/ui';
import { ResponsiveDialogContent } from '@/features/cards/ResponsiveDialogContent';
import { messageOf } from '@/features/customize/customize-view';
import { ErrorBox } from '@/features/customize/ErrorBox';
import { todayISO } from '@/lib/dates';
import { formatBRL } from '@/lib/money';
import { ValidationError } from '@/services/errors';
import { useCreateInvestment, useRemoveInvestment, useUpdateInvestment } from '@/services/queries';
import { useMascot } from '@/stores/mascot';
import type { Investment, InvestmentType, Liquidity, YieldIndex } from '@/types/entities';

import {
  emptyInvestmentForm,
  INVESTMENT_TYPE_LABEL,
  investmentToFormValues,
  LIQUIDITY_LABEL,
  YIELD_INDEX_LABEL,
  validateInvestmentForm,
  type InvestmentFormValues,
} from './investments-view';

const resolver: Resolver<InvestmentFormValues> = (values) => {
  const result = validateInvestmentForm(values);
  if (result.ok) return { values, errors: {} };
  const errors = Object.fromEntries(
    Object.entries(result.errors).map(([key, message]) => [key, { type: 'validation', message }]),
  ) as FieldErrors<InvestmentFormValues>;
  return { values: {}, errors };
};

/** Cadastro/edição de investimento. `investment` nulo = fechado; `'new'` = cadastro. */
export function InvestmentFormDialog({
  investment,
  onOpenChange,
}: {
  investment: Investment | 'new' | null;
  onOpenChange: (open: boolean) => void;
}) {
  const editing = investment !== null && investment !== 'new' ? investment : undefined;
  return (
    <Dialog open={investment !== null} onOpenChange={onOpenChange}>
      <ResponsiveDialogContent size="md">
        <DialogHeader>
          <DialogTitle>{editing ? `Editar ${editing.name}` : 'Novo investimento'}</DialogTitle>
          <DialogDescription>Anote onde o dinheiro está aplicado e quanto vale hoje.</DialogDescription>
        </DialogHeader>
        {investment !== null ? (
          <InvestmentForm
            key={editing?.id ?? 'new'}
            investment={editing}
            onSaved={() => {
              onOpenChange(false);
            }}
          />
        ) : null}
      </ResponsiveDialogContent>
    </Dialog>
  );
}

function InvestmentForm({ investment, onSaved }: { investment: Investment | undefined; onSaved: () => void }) {
  const create = useCreateInvestment();
  const update = useUpdateInvestment();
  const { reactTo } = useMascot();
  const [formError, setFormError] = useState<string | null>(null);
  const defaults = investment ? investmentToFormValues(investment) : emptyInvestmentForm(todayISO());
  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<InvestmentFormValues>({ defaultValues: defaults, resolver });
  const yieldIndex = useWatch({ control, name: 'yieldIndex' });

  async function onSubmit(form: InvestmentFormValues) {
    const result = validateInvestmentForm(form);
    if (!result.ok) return;
    setFormError(null);
    try {
      if (investment) {
        // null apaga o vencimento na edição (o patch ignora undefined).
        const maturity = form.maturity === '' ? null : form.maturity;
        // Idem para o indexador: sem ele, o investimento volta a ser atualizado à mão.
        const yieldIndex = result.input.yieldIndex ?? null;
        const yieldRate = result.input.yieldRate ?? null;
        await update.mutateAsync({ id: investment.id, patch: { ...result.input, maturity, yieldIndex, yieldRate } });
        toast({ tone: 'success', title: 'Investimento atualizado', description: form.name });
      } else {
        await create.mutateAsync(result.input);
        toast({ tone: 'success', title: 'Investimento cadastrado!', description: form.name });
        reactTo('proud', `${formatBRL(result.input.currentAmount)} trabalhando por você. Cada aporte conta!`);
      }
      onSaved();
    } catch (error) {
      if (error instanceof ValidationError) {
        for (const issue of error.issues) {
          if (issue.path in defaults) setError(issue.path as keyof InvestmentFormValues, { message: issue.message });
          else setFormError(issue.message);
        }
      } else setFormError(messageOf(error));
    }
  }

  const select = <T extends string>(name: 'type' | 'liquidity', labels: Record<T, string>) => (
    <Controller
      control={control}
      name={name}
      render={({ field }) => (
        <Select value={field.value} onValueChange={field.onChange}>
          <SelectTrigger onBlur={field.onBlur}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {(Object.keys(labels) as T[]).map((key) => (
              <SelectItem key={key} value={key}>
                {labels[key]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    />
  );

  return (
    <form noValidate onSubmit={(event) => void handleSubmit(onSubmit)(event)} className="grid gap-4">
      <FormField label="Nome" required error={errors.name?.message}>
        <Input autoComplete="off" placeholder="Ex.: CDB do banco" {...register('name')} />
      </FormField>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Tipo" required>
          {select<InvestmentType>('type', INVESTMENT_TYPE_LABEL)}
        </FormField>
        <FormField label="Instituição" required error={errors.institution?.message}>
          <Input autoComplete="off" placeholder="Ex.: Corretora Horizonte" {...register('institution')} />
        </FormField>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Valor aplicado" required error={errors.investedAmount?.message}>
          <Input
            inputMode="decimal"
            leading="R$"
            placeholder="0,00"
            className="tabular"
            {...register('investedAmount')}
          />
        </FormField>
        <FormField label="Valor atual" error={errors.currentAmount?.message}>
          <Input
            inputMode="decimal"
            leading="R$"
            placeholder="Igual ao aplicado"
            className="tabular"
            {...register('currentAmount')}
          />
        </FormField>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <FormField label="Data da aplicação" required error={errors.date?.message}>
          <Input type="date" {...register('date')} />
        </FormField>
        <FormField label="Vencimento" error={errors.maturity?.message}>
          <Input type="date" {...register('maturity')} />
        </FormField>
        <FormField label="Liquidez" required>
          {select<Liquidity>('liquidity', LIQUIDITY_LABEL)}
        </FormField>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Rende junto com" description="Deixe em branco para atualizar o valor atual à mão.">
          <Controller
            control={control}
            name="yieldIndex"
            render={({ field }) => (
              <Select
                value={field.value === '' ? 'none' : field.value}
                onValueChange={(v) => {
                  field.onChange(v === 'none' ? '' : v);
                }}
              >
                <SelectTrigger onBlur={field.onBlur}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Nenhum (manual)</SelectItem>
                  {(Object.keys(YIELD_INDEX_LABEL) as YieldIndex[]).map((key) => (
                    <SelectItem key={key} value={key}>
                      {YIELD_INDEX_LABEL[key]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          />
        </FormField>
        {yieldIndex !== '' ? (
          <FormField
            label={`Rende quanto do ${YIELD_INDEX_LABEL[yieldIndex]}?`}
            error={errors.yieldRate?.message ?? errors.yieldIndex?.message}
          >
            <Input inputMode="decimal" trailing="%" placeholder="100" className="tabular" {...register('yieldRate')} />
          </FormField>
        ) : null}
      </div>
      {yieldIndex !== '' ? (
        <p className="text-muted -mt-2 text-xs">
          O valor atual é atualizado sozinho nos dias úteis, mas só se a automação de rentabilidade (N8N) estiver ligada
          no seu servidor. Sem ela, o valor fica como você digitou.
        </p>
      ) : null}
      <FormField label="Objetivo" error={errors.goal?.message}>
        <Input autoComplete="off" placeholder="Ex.: aposentadoria, viagem" maxLength={120} {...register('goal')} />
      </FormField>
      <ErrorBox message={formError} />
      <DialogFooter>
        <DialogClose asChild>
          <Button variant="ghost">Cancelar</Button>
        </DialogClose>
        <Button type="submit" loading={create.isPending || update.isPending}>
          {investment ? 'Salvar alterações' : 'Cadastrar'}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** Confirmação de remoção. O serviço recusa tirar o único investimento de uma meta vinculada. */
export function RemoveInvestmentDialog({
  investment,
  onOpenChange,
}: {
  investment: Investment | null;
  onOpenChange: (open: boolean) => void;
}) {
  const remove = useRemoveInvestment();
  const [error, setError] = useState<string | null>(null);

  async function confirm() {
    if (!investment) return;
    setError(null);
    try {
      await remove.mutateAsync(investment.id);
      toast({ title: 'Investimento removido', description: `${investment.name} saiu da sua carteira.` });
      onOpenChange(false);
    } catch (e) {
      setError(messageOf(e));
    }
  }

  return (
    <Dialog
      open={investment !== null}
      onOpenChange={(open) => {
        if (!open) setError(null);
        onOpenChange(open);
      }}
    >
      <ResponsiveDialogContent size="sm">
        <DialogHeader>
          <DialogTitle>Remover {investment?.name}?</DialogTitle>
          <DialogDescription>
            Ele sai da carteira de investimentos e do patrimônio. Isso não mexe no dinheiro de verdade, só no registro.
          </DialogDescription>
        </DialogHeader>
        <ErrorBox message={error} />
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="ghost">{error ? 'Entendi' : 'Cancelar'}</Button>
          </DialogClose>
          {error ? null : (
            <Button variant="danger" loading={remove.isPending} onClick={() => void confirm()}>
              Remover
            </Button>
          )}
        </DialogFooter>
      </ResponsiveDialogContent>
    </Dialog>
  );
}
