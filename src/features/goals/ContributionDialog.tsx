import { useState } from 'react';
import { useForm } from 'react-hook-form';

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
  toast,
} from '@/components/ui';
import { ResponsiveDialogContent } from '@/features/cards/ResponsiveDialogContent';
import { todayISO } from '@/lib/dates';
import { formatBRL, parseBRL } from '@/lib/money';
import { useAddContribution } from '@/services/queries';
import { useMascot } from '@/stores/mascot';
import { useReducedMotionEffective } from '@/stores/ui-preferences';
import type { Goal } from '@/types/entities';

import { fireConfetti } from './celebrate';
import { ErrorBox } from './GoalFormDialog';
import { messageOf, milestoneMessage } from './goals-view';

interface ContributionForm {
  amount: string;
  date: string;
  note: string;
}

/** "Guardei R$ 200 hoje": registra o aporte; marco cruzado = Fox comemora + confete; meta concluída = confete maior. */
export function ContributionDialog({
  goal,
  open,
  onOpenChange,
}: {
  goal: Goal;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <ResponsiveDialogContent size="sm">
        <DialogHeader>
          <DialogTitle>Guardei dinheiro</DialogTitle>
          <DialogDescription>Registre quanto foi para a meta {goal.name}.</DialogDescription>
        </DialogHeader>
        {open ? (
          <Form
            goal={goal}
            onSaved={() => {
              onOpenChange(false);
            }}
          />
        ) : null}
      </ResponsiveDialogContent>
    </Dialog>
  );
}

function Form({ goal, onSaved }: { goal: Goal; onSaved: () => void }) {
  const add = useAddContribution();
  const { reactTo } = useMascot();
  const reduced = useReducedMotionEffective();
  const [formError, setFormError] = useState<string | null>(null);
  const today = todayISO();
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<ContributionForm>({ defaultValues: { amount: '', date: today, note: '' } });

  async function onSubmit(form: ContributionForm) {
    const amount = parseBRL(form.amount);
    if (amount === null || amount <= 0) return;
    setFormError(null);
    try {
      const result = await add.mutateAsync({ goalId: goal.id, amount, date: form.date, note: form.note.trim() });
      const message = milestoneMessage(goal.name, result.newMilestones, result.completed);
      if (message) {
        reactTo('celebrate', message, 6000);
        if (!reduced) void fireConfetti(result.completed);
      } else {
        reactTo('proud', `Mais ${formatBRL(amount)} na meta ${goal.name}. Cada aporte conta!`);
      }
      toast({
        tone: 'success',
        title: result.completed ? 'Meta concluída!' : 'Aporte registrado',
        description: `${formatBRL(amount)} em ${goal.name}`,
      });
      onSaved();
    } catch (error) {
      setFormError(messageOf(error));
    }
  }

  return (
    <form noValidate onSubmit={(event) => void handleSubmit(onSubmit)(event)} className="grid gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Valor" required error={errors.amount?.message}>
          <Input
            inputMode="decimal"
            leading="R$"
            placeholder="0,00"
            className="tabular"
            autoFocus
            {...register('amount', {
              validate: (v) => {
                const cents = parseBRL(v);
                return (cents !== null && cents > 0) || 'Informe quanto guardou, ex.: 200,00.';
              },
            })}
          />
        </FormField>
        <FormField label="Data" required error={errors.date?.message}>
          <Input
            type="date"
            max={today}
            {...register('date', {
              validate: (v) =>
                (v !== '' && v <= today) || 'Use a data de hoje ou de antes: registre quando o aporte acontecer.',
            })}
          />
        </FormField>
      </div>
      <FormField label="Anotação" error={errors.note?.message}>
        <Input autoComplete="off" maxLength={200} placeholder="Ex.: sobra do mês" {...register('note')} />
      </FormField>
      <ErrorBox message={formError} />
      <DialogFooter>
        <DialogClose asChild>
          <Button variant="ghost">Cancelar</Button>
        </DialogClose>
        <Button type="submit" loading={add.isPending}>
          Registrar aporte
        </Button>
      </DialogFooter>
    </form>
  );
}
