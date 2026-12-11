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
import { ServiceError, ValidationError } from '@/services/errors';
import { useCategories, useCreateDebt, useUpdateDebt } from '@/services/queries';
import type { Debt, DebtType } from '@/types/entities';

import {
  DEBT_TYPE_LABEL,
  debtToFormValues,
  EMPTY_DEBT_FORM,
  validateDebtForm,
  type DebtFormValues,
} from './fixed-view';

const resolver: Resolver<DebtFormValues> = (values) => {
  const result = validateDebtForm(values);
  if (result.ok) return { values, errors: {} };
  const errors = Object.fromEntries(
    Object.entries(result.errors).map(([key, message]) => [key, { type: 'validation', message }]),
  ) as FieldErrors<DebtFormValues>;
  return { values: {}, errors };
};

/** Cadastro/edição de dívida (recorrente, parcelamento, financiamento). `debt` nulo = fechado; `'new'` = cadastro. */
export function DebtFormDialog({
  debt,
  onOpenChange,
}: {
  debt: Debt | 'new' | null;
  onOpenChange: (open: boolean) => void;
}) {
  const editing = debt !== null && debt !== 'new' ? debt : undefined;
  return (
    <Dialog open={debt !== null} onOpenChange={onOpenChange}>
      <ResponsiveDialogContent size="md">
        <DialogHeader>
          <DialogTitle>{editing ? `Editar ${editing.name}` : 'Nova dívida ou conta recorrente'}</DialogTitle>
          <DialogDescription>
            As parcelas que faltam viram lançamentos previstos, um por mês, no dia do vencimento.
          </DialogDescription>
        </DialogHeader>
        {debt !== null ? (
          <DebtForm
            key={editing?.id ?? 'new'}
            debt={editing}
            onSaved={() => {
              onOpenChange(false);
            }}
          />
        ) : null}
      </ResponsiveDialogContent>
    </Dialog>
  );
}

function DebtForm({ debt, onSaved }: { debt: Debt | undefined; onSaved: () => void }) {
  const categories = useCategories();
  const create = useCreateDebt();
  const update = useUpdateDebt();
  const [formError, setFormError] = useState<string | null>(null);
  const defaults = debt ? debtToFormValues(debt) : EMPTY_DEBT_FORM;
  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<DebtFormValues>({ defaultValues: defaults, resolver });
  const type = useWatch({ control, name: 'type' });

  async function onSubmit(form: DebtFormValues) {
    const result = validateDebtForm(form);
    if (!result.ok) return;
    setFormError(null);
    try {
      if (debt) await update.mutateAsync({ id: debt.id, patch: result.input });
      else await create.mutateAsync(result.input);
      toast({ tone: 'success', title: debt ? 'Dívida atualizada' : 'Dívida cadastrada', description: form.name });
      onSaved();
    } catch (error) {
      if (error instanceof ValidationError) {
        for (const issue of error.issues) {
          if (issue.path in defaults) setError(issue.path as keyof DebtFormValues, { message: issue.message });
          else setFormError(issue.message);
        }
      } else {
        setFormError(error instanceof ServiceError ? error.message : 'Não deu para salvar agora. Tente de novo.');
      }
    }
  }

  return (
    <form noValidate onSubmit={(event) => void handleSubmit(onSubmit)(event)} className="grid gap-4">
      <FormField label="Nome" required error={errors.name?.message}>
        <Input autoComplete="off" placeholder="Ex.: Financiamento do carro" {...register('name')} />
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
                  {(Object.keys(DEBT_TYPE_LABEL) as DebtType[]).map((t) => (
                    <SelectItem key={t} value={t}>
                      {DEBT_TYPE_LABEL[t]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          />
        </FormField>
        <FormField label="Categoria" required error={errors.categoryId?.message}>
          <Controller
            control={control}
            name="categoryId"
            render={({ field }) => (
              <Select value={field.value} onValueChange={field.onChange}>
                <SelectTrigger onBlur={field.onBlur}>
                  <SelectValue placeholder="Escolha" />
                </SelectTrigger>
                <SelectContent>
                  {(categories.data ?? [])
                    .filter((c) => c.kind === 'expense')
                    .map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            )}
          />
        </FormField>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Valor da parcela" required error={errors.installmentAmount?.message}>
          <Input
            inputMode="decimal"
            leading="R$"
            placeholder="850,00"
            className="tabular"
            {...register('installmentAmount')}
          />
        </FormField>
        <FormField label="Dia do vencimento" required error={errors.dueDay?.message}>
          <Input inputMode="numeric" maxLength={2} placeholder="10" {...register('dueDay')} />
        </FormField>
      </div>
      {type === 'recurring' ? null : (
        <div className="grid gap-4 sm:grid-cols-3">
          <FormField label="Total de parcelas" required error={errors.installmentsTotal?.message}>
            <Input inputMode="numeric" maxLength={3} placeholder="48" {...register('installmentsTotal')} />
          </FormField>
          <FormField label="Já pagas" error={errors.installmentsPaid?.message}>
            <Input inputMode="numeric" maxLength={3} {...register('installmentsPaid')} />
          </FormField>
          <FormField label="Juros ao mês (%)" error={errors.interestRate?.message}>
            <Input inputMode="decimal" placeholder="1,49" {...register('interestRate')} />
          </FormField>
        </div>
      )}
      {formError ? (
        <p role="alert" className="text-danger-text bg-danger/12 rounded-input px-3 py-2 text-sm">
          {formError}
        </p>
      ) : null}
      <DialogFooter>
        <DialogClose asChild>
          <Button variant="ghost">Cancelar</Button>
        </DialogClose>
        <Button type="submit" loading={create.isPending || update.isPending}>
          {debt ? 'Salvar alterações' : 'Cadastrar'}
        </Button>
      </DialogFooter>
    </form>
  );
}
