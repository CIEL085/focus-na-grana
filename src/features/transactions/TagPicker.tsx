import { Plus } from 'lucide-react';
import { useId, useState } from 'react';

import { Button, Chip, Input, Skeleton } from '@/components/ui';
import { ServiceError } from '@/services/errors';
import { useCreateTag, useTags } from '@/services/queries';
import type { Category } from '@/types/entities';

interface TagPickerProps {
  value: string[];
  onChange: (value: string[]) => void;
  /** Categoria escolhida: as tags dela aparecem primeiro e a tag nova herda a cor e o vínculo. */
  category: Pick<Category, 'id' | 'color'> | undefined;
}

/** Tags selecionáveis com criação na hora (§4.9: "criação inline ao lançar um gasto"). */
export function TagPicker({ value, onChange, category }: TagPickerProps) {
  const tags = useTags();
  const create = useCreateTag();
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const inputId = useId();

  const list = [...(tags.data ?? [])].sort(
    (a, b) =>
      Number(b.categoryId === category?.id) - Number(a.categoryId === category?.id) || a.name.localeCompare(b.name),
  );
  // Fora da categoria só aparecem as livres e as já marcadas, para a lista não virar um muro de chips.
  const visible = list.filter(
    (t) => t.categoryId === undefined || t.categoryId === category?.id || value.includes(t.id),
  );

  const toggle = (id: string, selected: boolean) => {
    onChange(selected ? [...value, id] : value.filter((v) => v !== id));
  };

  async function createTag() {
    const trimmed = name.trim();
    if (!trimmed || !category) return;
    const existing = list.find((t) => t.name.toLowerCase() === trimmed.toLowerCase());
    if (existing) {
      if (!value.includes(existing.id)) onChange([...value, existing.id]);
      setName('');
      return;
    }
    setError(null);
    try {
      const tag = await create.mutateAsync({ name: trimmed, color: category.color, categoryId: category.id });
      onChange([...value, tag.id]);
      setName('');
    } catch (e) {
      setError(e instanceof ServiceError ? e.message : 'Não deu para criar a tag agora.');
    }
  }

  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="text-sm font-medium">Tags</legend>
      {tags.isPending ? (
        <Skeleton className="h-8 w-2/3" />
      ) : (
        <div className="flex flex-wrap gap-1.5">
          {visible.map((tag) => (
            <Chip
              key={tag.id}
              size="sm"
              dotColor={tag.color}
              selected={value.includes(tag.id)}
              onSelectedChange={(selected) => {
                toggle(tag.id, selected);
              }}
            >
              {tag.name}
            </Chip>
          ))}
          {visible.length === 0 ? <span className="text-muted text-xs">Nenhuma tag ainda.</span> : null}
        </div>
      )}
      <div className="flex gap-2">
        <label htmlFor={inputId} className="sr-only">
          Nova tag
        </label>
        <Input
          id={inputId}
          value={name}
          maxLength={30}
          disabled={!category}
          placeholder={category ? 'Nova tag, ex.: presente' : 'Escolha a categoria para criar tags'}
          className="h-9"
          onChange={(event) => {
            setName(event.target.value);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              void createTag();
            }
          }}
        />
        <Button
          variant="secondary"
          size="sm"
          icon={<Plus />}
          disabled={!category || name.trim() === ''}
          loading={create.isPending}
          onClick={() => void createTag()}
          className="h-9 shrink-0"
        >
          Criar
        </Button>
      </div>
      {error ? (
        <p role="alert" className="text-danger-text text-xs font-medium">
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}
