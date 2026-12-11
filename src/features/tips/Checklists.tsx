import { RotateCcw } from 'lucide-react';

import { Button, Checkbox, ProgressBar } from '@/components/ui';
import { SectionCard } from '@/features/dashboard/bits';
import { useMascot } from '@/stores/mascot';

import { CHECKLISTS, doneCount, useChecklistProgress, type Checklist } from './checklist-data';

/** Checklists interativos; o progresso fica salvo neste navegador. */
export function Checklists() {
  return (
    <div className="flex flex-col gap-4">
      <p className="text-muted text-sm">Marque no seu ritmo: o progresso fica salvo neste navegador.</p>
      <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
        {CHECKLISTS.map((list) => (
          <ChecklistCard key={list.id} list={list} />
        ))}
      </div>
    </div>
  );
}

function ChecklistCard({ list }: { list: Checklist }) {
  const progress = useChecklistProgress((s) => s.progress);
  const setItem = useChecklistProgress((s) => s.setItem);
  const reset = useChecklistProgress((s) => s.reset);
  const { reactTo } = useMascot();
  const done = progress[list.id] ?? [];
  const count = doneCount(list, progress);
  const total = list.items.length;

  return (
    <SectionCard title={list.title} description={list.description}>
      <div className="flex flex-col gap-1.5">
        <ProgressBar
          value={count}
          max={total}
          tone={count === total ? 'success' : 'brand'}
          size="sm"
          label={`Progresso do checklist ${list.title}`}
          valueText={`${count} de ${total} itens`}
        />
        <div className="flex min-h-8 items-center justify-between gap-2">
          <p className="text-muted tabular text-xs">
            {count === total ? 'Tudo certo por aqui. Mandou bem!' : `${count} de ${total} feitos`}
          </p>
          {count > 0 ? (
            <Button
              size="sm"
              variant="ghost"
              icon={<RotateCcw />}
              aria-label={`Recomeçar o checklist ${list.title}`}
              onClick={() => {
                reset(list.id);
              }}
            >
              Recomeçar
            </Button>
          ) : null}
        </div>
      </div>
      <ul className="flex flex-col gap-1">
        {list.items.map((item) => {
          const id = `${list.id}-${item.id}`;
          const checked = done.includes(item.id);
          return (
            <li key={item.id} className="hover:bg-primary/4 rounded-input flex items-start gap-3 px-2 py-2">
              <Checkbox
                id={id}
                checked={checked}
                className="mt-0.5"
                onCheckedChange={(value) => {
                  const on = value === true;
                  setItem(list.id, item.id, on);
                  if (on && count + 1 === total) reactTo('celebrate', `Checklist "${list.title}" completo!`);
                }}
              />
              <label
                htmlFor={id}
                className={
                  checked ? 'text-muted cursor-pointer text-sm line-through' : 'cursor-pointer text-sm leading-snug'
                }
              >
                {item.label}
              </label>
            </li>
          );
        })}
      </ul>
    </SectionCard>
  );
}
