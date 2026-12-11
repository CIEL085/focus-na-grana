import { useState } from 'react';
import { Controller, useForm, useWatch, type FieldErrors, type Resolver } from 'react-hook-form';

import {
  Button,
  Checkbox,
  cn,
  Dialog,
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  FormField,
  Input,
  SegmentedControl,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
  toast,
} from '@/components/ui';
import { ResponsiveDialogContent } from '@/features/cards/ResponsiveDialogContent';
import { ColorPicker } from '@/features/customize/ColorPicker';
import { IconPicker } from '@/features/customize/IconPicker';
import { todayISO } from '@/lib/dates';
import { formatBRL } from '@/lib/money';
import { ValidationError } from '@/services/errors';
import { useCreateGoal, useDebts, useInvestments, useUpdateGoal } from '@/services/queries';
import { useMascot } from '@/stores/mascot';
import type { Goal, GoalFundingMode, GoalKind } from '@/types/entities';

import { GoalCover } from './GoalCover';
import {
  COVER_KINDS,
  emptyGoalForm,
  FUNDING_HINT,
  FUNDING_LABEL,
  GOAL_KIND_LABEL,
  goalToFormValues,
  messageOf,
  validateGoalForm,
  type GoalFormValues,
} from './goals-view';

export function ErrorBox({ message }: { message: string | null }) {
  return message ? (
    <p role="alert" className="text-danger-text bg-danger/12 rounded-input px-3 py-2 text-sm leading-relaxed">
      {message}
    </p>
  ) : null;
}

/** Cadastro/edição de meta. `goal` nulo = fechado; `'new'` = cadastro. */
export function GoalFormDialog({
  goal,
  onOpenChange,
}: {
  goal: Goal | 'new' | null;
  onOpenChange: (open: boolean) => void;
}) {
  const editing = goal !== null && goal !== 'new' ? goal : undefined;
  return (
    <Dialog open={goal !== null} onOpenChange={onOpenChange}>
      <ResponsiveDialogContent size="lg">
        <DialogHeader>
          <DialogTitle>{editing ? `Editar ${editing.name}` : 'Nova meta'}</DialogTitle>
          <DialogDescription>
            Um destino para o seu dinheiro, com valor, prazo e o jeito de chegar lá.
          </DialogDescription>
        </DialogHeader>
        {goal !== null ? (
          <GoalForm
            key={editing?.id ?? 'new'}
            goal={editing}
            onSaved={() => {
              onOpenChange(false);
            }}
          />
        ) : null}
      </ResponsiveDialogContent>
    </Dialog>
  );
}

const FUNDING_MODES = Object.keys(FUNDING_LABEL) as GoalFundingMode[];

function GoalForm({ goal, onSaved }: { goal: Goal | undefined; onSaved: () => void }) {
  const create = useCreateGoal();
  const update = useUpdateGoal();
  const investments = useInvestments();
  const debts = useDebts();
  const { reactTo } = useMascot();
  const [formError, setFormError] = useState<string | null>(null);
  const today = todayISO();
  const minDeadline = goal ? goal.createdAt : today;
  const defaults = goal ? goalToFormValues(goal) : emptyGoalForm(today);

  const resolver: Resolver<GoalFormValues> = (values) => {
    const result = validateGoalForm(values, minDeadline);
    if (result.ok) return { values, errors: {} };
    const errors = Object.fromEntries(
      Object.entries(result.errors).map(([key, message]) => [key, { type: 'validation', message }]),
    ) as FieldErrors<GoalFormValues>;
    return { values: {}, errors };
  };

  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<GoalFormValues>({ defaultValues: defaults, resolver });
  const fundingMode = useWatch({ control, name: 'fundingMode' });
  const milestonesMode = useWatch({ control, name: 'milestonesMode' });
  const linkedDebtId = useWatch({ control, name: 'linkedDebtId' });
  const preview = useWatch({ control, name: ['kind', 'color', 'icon'] });

  const payableDebts = (debts.data ?? []).filter((d) => d.type !== 'recurring' && d.installmentsTotal >= 1);
  const selectedDebt = payableDebts.find((d) => d.id === linkedDebtId);
  const linked = fundingMode === 'linkedInvestments' || fundingMode === 'linkedDebt';

  async function onSubmit(form: GoalFormValues) {
    const result = validateGoalForm(form, minDeadline);
    if (!result.ok) return;
    setFormError(null);
    try {
      if (goal) {
        await update.mutateAsync({ id: goal.id, patch: result.input });
        toast({ tone: 'success', title: 'Meta atualizada', description: form.name });
      } else {
        await create.mutateAsync(result.input);
        toast({ tone: 'success', title: 'Meta criada!', description: form.name });
        reactTo('happy', `Meta ${form.name.trim()} criada! Um passo de cada vez, a gente chega lá.`);
      }
      onSaved();
    } catch (error) {
      if (error instanceof ValidationError) {
        for (const issue of error.issues) {
          if (issue.path in defaults) setError(issue.path as keyof GoalFormValues, { message: issue.message });
          else setFormError(issue.message);
        }
      } else setFormError(messageOf(error));
    }
  }

  return (
    <form noValidate onSubmit={(event) => void handleSubmit(onSubmit)(event)} className="grid gap-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Nome" required error={errors.name?.message}>
          <Input autoComplete="off" placeholder="Ex.: Viagem de férias" maxLength={60} {...register('name')} />
        </FormField>
        <FormField label="Tipo" required>
          <Controller
            control={control}
            name="kind"
            render={({ field }) => (
              <Select value={field.value} onValueChange={field.onChange}>
                <SelectTrigger onBlur={field.onBlur}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(GOAL_KIND_LABEL) as GoalKind[]).map((kind) => (
                    <SelectItem key={kind} value={kind}>
                      {GOAL_KIND_LABEL[kind]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          />
        </FormField>
      </div>

      <FormField label="Como a meta anda" required description={FUNDING_HINT[fundingMode]}>
        <Controller
          control={control}
          name="fundingMode"
          render={({ field }) => (
            <Select value={field.value} onValueChange={field.onChange}>
              <SelectTrigger onBlur={field.onBlur}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {FUNDING_MODES.map((mode) => (
                  <SelectItem key={mode} value={mode}>
                    {FUNDING_LABEL[mode]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        />
      </FormField>

      {fundingMode === 'linkedInvestments' ? (
        <fieldset
          className="flex flex-col gap-2"
          aria-describedby={errors.linkedInvestmentIds ? 'inv-erro' : undefined}
        >
          <legend className="mb-2 text-sm font-medium">Investimentos que contam para a meta</legend>
          {investments.data && investments.data.length > 0 ? (
            <Controller
              control={control}
              name="linkedInvestmentIds"
              render={({ field }) => (
                <ul className="border-border rounded-input flex max-h-48 flex-col divide-y overflow-y-auto border">
                  {investments.data.map((inv) => {
                    const checked = field.value.includes(inv.id);
                    return (
                      <li key={inv.id}>
                        <label className="flex cursor-pointer items-center gap-3 px-3 py-2.5 text-sm">
                          <Checkbox
                            checked={checked}
                            onCheckedChange={(next) => {
                              field.onChange(
                                next === true ? [...field.value, inv.id] : field.value.filter((id) => id !== inv.id),
                              );
                            }}
                          />
                          <span className="min-w-0 flex-1 truncate">{inv.name}</span>
                          <span className="tabular text-muted">{formatBRL(inv.currentAmount)}</span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              )}
            />
          ) : (
            <p className="text-muted text-sm">
              {investments.isPending
                ? 'Carregando seus investimentos…'
                : 'Você ainda não cadastrou investimentos. Cadastre em Investimentos e volte aqui para vincular.'}
            </p>
          )}
          {errors.linkedInvestmentIds?.message ? (
            <p id="inv-erro" className="text-danger-text text-sm">
              {errors.linkedInvestmentIds.message}
            </p>
          ) : null}
        </fieldset>
      ) : null}

      {fundingMode === 'linkedDebt' ? (
        <FormField
          label="Dívida"
          required
          error={errors.linkedDebtId?.message}
          description={
            selectedDebt
              ? `Alvo: ${formatBRL(selectedDebt.installmentsTotal * selectedDebt.installmentAmount)} (${selectedDebt.installmentsTotal} parcelas de ${formatBRL(selectedDebt.installmentAmount)}).`
              : payableDebts.length === 0 && !debts.isPending
                ? 'Nenhuma dívida parcelada cadastrada. Cadastre em Fixas e dívidas.'
                : undefined
          }
        >
          <Controller
            control={control}
            name="linkedDebtId"
            render={({ field }) => (
              <Select value={field.value} onValueChange={field.onChange} disabled={payableDebts.length === 0}>
                <SelectTrigger onBlur={field.onBlur}>
                  <SelectValue placeholder="Escolha a dívida" />
                </SelectTrigger>
                <SelectContent>
                  {payableDebts.map((d) => (
                    <SelectItem key={d.id} value={d.id}>
                      {d.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          />
        </FormField>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        {fundingMode !== 'linkedDebt' ? (
          <FormField label="Valor-alvo" required error={errors.targetAmount?.message}>
            <Input
              inputMode="decimal"
              leading="R$"
              placeholder="0,00"
              className="tabular"
              {...register('targetAmount')}
            />
          </FormField>
        ) : null}
        <FormField label="Prazo" required error={errors.deadline?.message}>
          <Input type="date" min={minDeadline} {...register('deadline')} />
        </FormField>
        {!linked ? (
          <FormField label="Já tenho guardado" error={errors.initialAmount?.message}>
            <Input
              inputMode="decimal"
              leading="R$"
              placeholder="0,00"
              className="tabular"
              {...register('initialAmount')}
            />
          </FormField>
        ) : null}
        {fundingMode === 'monthly' ? (
          <FormField label="Aporte mensal previsto" required error={errors.monthlyContribution?.message}>
            <Input
              inputMode="decimal"
              leading="R$"
              placeholder="0,00"
              className="tabular"
              {...register('monthlyContribution')}
            />
          </FormField>
        ) : null}
      </div>

      <FormField label="Descrição" error={errors.description?.message}>
        <Textarea
          rows={2}
          maxLength={300}
          placeholder="Por que essa meta importa para você?"
          {...register('description')}
        />
      </FormField>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-medium">Marcos para comemorar</legend>
        <Controller
          control={control}
          name="milestonesMode"
          render={({ field }) => (
            <SegmentedControl
              label="Marcos"
              size="sm"
              options={[
                { value: 'default', label: '25, 50, 75 e 100%' },
                { value: 'custom', label: 'Personalizados' },
              ]}
              value={field.value}
              onValueChange={field.onChange}
            />
          )}
        />
        {milestonesMode === 'custom' ? (
          <FormField
            label="Percentuais"
            description="Separados por vírgula, de 1 a 100."
            error={errors.milestonesText?.message}
          >
            <Input inputMode="numeric" autoComplete="off" placeholder="10, 50, 100" {...register('milestonesText')} />
          </FormField>
        ) : null}
      </fieldset>

      <Controller
        control={control}
        name="cover"
        render={({ field }) => (
          <CoverPicker
            value={field.value}
            onChange={field.onChange}
            kind={preview[0]}
            color={preview[1]}
            icon={preview[2]}
          />
        )}
      />
      <div className="grid gap-5 sm:grid-cols-2">
        {/* Os rádios sr-only da grade rolável alongariam a rolagem do diálogo: o contêiner os recorta. */}
        <div className="relative -m-1 overflow-hidden p-1">
          <Controller
            control={control}
            name="icon"
            render={({ field }) => <IconPicker name="goal-icon" value={field.value} onChange={field.onChange} />}
          />
        </div>
        <Controller
          control={control}
          name="color"
          render={({ field }) => <ColorPicker name="goal-color" value={field.value} onChange={field.onChange} />}
        />
      </div>

      <ErrorBox message={formError} />
      <DialogFooter>
        <DialogClose asChild>
          <Button variant="ghost">Cancelar</Button>
        </DialogClose>
        <Button type="submit" loading={create.isPending || update.isPending}>
          {goal ? 'Salvar alterações' : 'Criar meta'}
        </Button>
      </DialogFooter>
    </form>
  );
}

const COVER_OPTIONS: { value: string; label: string }[] = [
  { value: '', label: 'Imagem do tipo' },
  ...COVER_KINDS.map((k) => ({ value: k, label: GOAL_KIND_LABEL[k] })),
  { value: 'gradient', label: 'Gradiente da cor' },
];

function CoverPicker({
  value,
  onChange,
  kind,
  color,
  icon,
}: {
  value: string;
  onChange: (value: string) => void;
  kind: GoalKind;
  color: string;
  icon: string;
}) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 text-sm font-medium">Capa</legend>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {COVER_OPTIONS.map((option) => (
          <label key={option.value || 'tipo'} className="cursor-pointer">
            <input
              type="radio"
              name="goal-cover"
              value={option.value}
              checked={value === option.value}
              onChange={() => {
                onChange(option.value);
              }}
              className="peer sr-only"
            />
            <span
              className={cn(
                'rounded-input border-border flex flex-col overflow-hidden border text-xs',
                'hover:border-brand-500/50 transition-colors duration-150',
                'peer-checked:border-brand-500 peer-checked:ring-brand-500 peer-checked:ring-1',
                'peer-focus-visible:ring-brand-500/60 peer-focus-visible:ring-3',
              )}
            >
              <GoalCover goal={{ cover: option.value, kind, color, icon }} showIcon={false} className="h-14" />
              <span className="px-2 py-1.5">{option.label}</span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
