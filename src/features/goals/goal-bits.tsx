import { Archive, ArchiveRestore, Copy, MoreHorizontal, Pause, Pencil, Play } from 'lucide-react';

import {
  Badge,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  IconButton,
  toast,
} from '@/components/ui';
import { useArchiveGoal, useDuplicateGoal, usePauseGoal, useResumeGoal } from '@/services/queries';
import type { GoalProgress } from '@/services/types';
import type { Goal } from '@/types/entities';

import { displayStatus, messageOf, STATUS_META } from './goals-view';

export function GoalStatusBadge({ progress }: { progress: Pick<GoalProgress, 'goal' | 'pace'> }) {
  const meta = STATUS_META[displayStatus(progress)];
  return <Badge tone={meta.tone}>{meta.label}</Badge>;
}

/** Menu de ações da meta: editar, pausar/retomar, duplicar, arquivar/reativar. */
export function GoalActionsMenu({
  goal,
  onEdit,
  onDuplicated,
}: {
  goal: Goal;
  onEdit: () => void;
  onDuplicated?: (copy: Goal) => void;
}) {
  const pause = usePauseGoal();
  const resume = useResumeGoal();
  const archive = useArchiveGoal();
  const duplicate = useDuplicateGoal();

  const run = async (action: () => Promise<unknown>, title: string, description?: string) => {
    try {
      await action();
      toast({ tone: 'success', title, ...(description !== undefined && { description }) });
    } catch (error) {
      toast({ tone: 'danger', title: 'Não deu certo', description: messageOf(error) });
    }
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <IconButton label={`Ações da meta ${goal.name}`} size="sm">
          <MoreHorizontal />
        </IconButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onSelect={onEdit}>
          <Pencil /> Editar
        </DropdownMenuItem>
        {goal.status === 'active' ? (
          <DropdownMenuItem
            onSelect={() => void run(() => pause.mutateAsync(goal.id), 'Meta pausada', 'Ela espera você voltar.')}
          >
            <Pause /> Pausar
          </DropdownMenuItem>
        ) : null}
        {goal.status === 'paused' ? (
          <DropdownMenuItem onSelect={() => void run(() => resume.mutateAsync(goal.id), 'Meta retomada')}>
            <Play /> Retomar
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuItem
          onSelect={() =>
            void run(
              async () => {
                const copy = await duplicate.mutateAsync(goal.id);
                onDuplicated?.(copy);
              },
              'Meta duplicada',
              `${goal.name} (cópia) entrou no fim da lista.`,
            )
          }
        >
          <Copy /> Duplicar
        </DropdownMenuItem>
        {goal.status === 'archived' ? (
          <DropdownMenuItem onSelect={() => void run(() => resume.mutateAsync(goal.id), 'Meta reativada')}>
            <ArchiveRestore /> Reativar
          </DropdownMenuItem>
        ) : (
          <DropdownMenuItem
            onSelect={() =>
              void run(
                () => archive.mutateAsync(goal.id),
                'Meta arquivada',
                'Ela fica guardada no filtro Arquivadas e pode voltar quando quiser.',
              )
            }
          >
            <Archive /> Arquivar
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
