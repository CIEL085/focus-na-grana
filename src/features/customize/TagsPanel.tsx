import { MoreHorizontal, Pencil, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Controller, useForm, useWatch, type FieldErrors, type Resolver } from 'react-hook-form';

import { FOX_POSES } from '@/components/mascot/fox-poses';
import {
  Button,
  Card,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  EmptyState,
  FormField,
  IconButton,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
  toast,
} from '@/components/ui';
import { LoadError } from '@/features/cards/card-bits';
import { ResponsiveDialogContent } from '@/features/cards/ResponsiveDialogContent';
import { ValidationError } from '@/services/errors';
import {
  useCategories,
  useCreateTag,
  useRemoveTag,
  useTags,
  useTransactions,
  useUnlinkTagCategory,
  useUpdateTag,
} from '@/services/queries';
import type { Category, Tag } from '@/types/entities';

import { CategoryIcon } from './CategoryVisuals';
import { ColorPicker } from './ColorPicker';
import { readableInk, SUGGESTED_COLORS } from './color';
import {
  countTagUsage,
  groupTags,
  messageOf,
  tagToFormValues,
  usageText,
  validateTagForm,
  type TagFormValues,
} from './customize-view';
import { ErrorBox } from './ErrorBox';

/** Tag como aparece no app: pílula com a cor do dado e texto preto ou branco (AA). */
function TagPill({ tag }: { tag: Pick<Tag, 'name' | 'color'> }) {
  return (
    <span
      className="rounded-chip inline-flex h-7 max-w-full items-center px-2.5 text-xs font-semibold"
      style={{ backgroundColor: tag.color, color: readableInk(tag.color) }}
    >
      <span className="truncate">#{tag.name}</span>
    </span>
  );
}

/** Tags livres ou vinculadas a uma categoria, com contagem de uso. */
export function TagsPanel() {
  const tags = useTags();
  const categories = useCategories({ includeArchived: true });
  // Todos os lançamentos, só para contar o uso de cada tag.
  const transactions = useTransactions();
  const [editing, setEditing] = useState<Tag | 'new' | null>(null);
  const [removing, setRemoving] = useState<Tag | null>(null);

  if (tags.isPending || categories.isPending) return <TagsSkeleton />;
  if (tags.isError || categories.isError) {
    return (
      <LoadError
        what="suas tags"
        onRetry={() => {
          void tags.refetch();
          void categories.refetch();
        }}
      />
    );
  }

  const usage = countTagUsage(transactions.data ?? []);
  const usageOf = (tag: Tag) => (transactions.isSuccess ? usageText(usage.get(tag.id) ?? 0) : 'Contando…');
  const groups = groupTags(tags.data, categories.data);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-muted max-w-[60ch] text-sm">
          Tags são etiquetas rápidas para achar gastos depois. Vincule a uma categoria (ex.: Alimentação → ifood,
          mercado) ou deixe livre para usar em qualquer uma.
        </p>
        <Button
          variant="secondary"
          icon={<Plus />}
          onClick={() => {
            setEditing('new');
          }}
        >
          Nova tag
        </Button>
      </div>

      {groups.length === 0 ? (
        <Card>
          <EmptyState
            illustration={<img src={FOX_POSES.searching} alt="" className="w-32" />}
            title="Nenhuma tag ainda"
            description="Crie a primeira, como “mercado” ou “viagem”, e use nos lançamentos para filtrar rapidinho."
            action={
              <Button
                icon={<Plus />}
                onClick={() => {
                  setEditing('new');
                }}
              >
                Criar tag
              </Button>
            }
          />
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {groups.map((group) => (
            <Card key={group.category?.id ?? 'livres'} className="flex flex-col">
              <header className="border-border flex items-center gap-3 border-b px-4 py-3">
                {group.category ? (
                  <CategoryIcon icon={group.category.icon} color={group.category.color} size="sm" />
                ) : null}
                <h3 className="min-w-0 flex-1 truncate font-semibold">
                  {group.category ? group.category.name : 'Tags livres'}
                  {group.category?.archived ? <span className="text-muted font-normal"> · arquivada</span> : null}
                </h3>
                <span className="text-muted tabular text-xs">{group.tags.length}</span>
              </header>
              <ul className="divide-border divide-y">
                {group.tags.map((tag) => (
                  <li key={tag.id} className="flex items-center gap-3 px-4 py-2.5">
                    <div className="min-w-0 flex-1">
                      <TagPill tag={tag} />
                    </div>
                    <span className="text-muted tabular shrink-0 text-xs">{usageOf(tag)}</span>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <IconButton label={`Ações da tag ${tag.name}`} size="sm">
                          <MoreHorizontal />
                        </IconButton>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem
                          onSelect={() => {
                            setEditing(tag);
                          }}
                        >
                          <Pencil aria-hidden /> Editar
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          destructive
                          onSelect={() => {
                            setRemoving(tag);
                          }}
                        >
                          <Trash2 aria-hidden /> Remover
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </li>
                ))}
              </ul>
            </Card>
          ))}
        </div>
      )}

      <TagFormDialog
        tag={editing}
        categories={categories.data}
        onOpenChange={(open) => {
          if (!open) setEditing(null);
        }}
      />
      <RemoveTagDialog
        tag={removing}
        usage={transactions.isSuccess && removing ? (usage.get(removing.id) ?? 0) : null}
        onOpenChange={(open) => {
          if (!open) setRemoving(null);
        }}
      />
    </div>
  );
}

// ------------------------------------------------------------- formulário

/** Valor do Select para "sem categoria" (o Radix não aceita item com valor vazio). */
const FREE = 'livre';

const resolver: Resolver<TagFormValues> = (values) => {
  const result = validateTagForm(values);
  if (result.ok) return { values, errors: {} };
  const errors = Object.fromEntries(
    Object.entries(result.errors).map(([key, message]) => [key, { type: 'validation', message }]),
  ) as FieldErrors<TagFormValues>;
  return { values: {}, errors };
};

function TagFormDialog({
  tag,
  categories,
  onOpenChange,
}: {
  tag: Tag | 'new' | null;
  categories: readonly Category[];
  onOpenChange: (open: boolean) => void;
}) {
  const editing = tag !== null && tag !== 'new' ? tag : undefined;
  return (
    <Dialog open={tag !== null} onOpenChange={onOpenChange}>
      <ResponsiveDialogContent size="md">
        <DialogHeader>
          <DialogTitle>{editing ? `Editar #${editing.name}` : 'Nova tag'}</DialogTitle>
          <DialogDescription>Uma palavra curta que ajuda a achar os lançamentos depois.</DialogDescription>
        </DialogHeader>
        {tag !== null ? (
          <TagForm
            key={editing?.id ?? 'new'}
            tag={editing}
            categories={categories}
            onSaved={() => {
              onOpenChange(false);
            }}
          />
        ) : null}
      </ResponsiveDialogContent>
    </Dialog>
  );
}

function TagForm({
  tag,
  categories,
  onSaved,
}: {
  tag: Tag | undefined;
  categories: readonly Category[];
  onSaved: () => void;
}) {
  const create = useCreateTag();
  const update = useUpdateTag();
  const unlink = useUnlinkTagCategory();
  const [formError, setFormError] = useState<string | null>(null);
  const defaults: TagFormValues = tag ? tagToFormValues(tag) : { name: '', color: SUGGESTED_COLORS[0], categoryId: '' };
  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<TagFormValues>({ defaultValues: defaults, resolver });
  const [name, color] = useWatch({ control, name: ['name', 'color'] });
  // Ativas para escolher; a atual entra mesmo arquivada para não sumir da edição.
  const options = categories.filter((c) => !c.archived || c.id === tag?.categoryId);

  async function onSubmit(form: TagFormValues) {
    const result = validateTagForm(form);
    if (!result.ok) return;
    setFormError(null);
    try {
      if (tag) {
        await update.mutateAsync({ id: tag.id, patch: result.input });
        if (result.input.categoryId === undefined && tag.categoryId !== undefined) await unlink.mutateAsync(tag.id);
      } else await create.mutateAsync(result.input);
      toast({ tone: 'success', title: tag ? 'Tag atualizada' : 'Tag criada!', description: `#${result.input.name}` });
      onSaved();
    } catch (error) {
      if (error instanceof ValidationError) {
        for (const issue of error.issues) {
          if (issue.path in defaults) setError(issue.path as keyof TagFormValues, { message: issue.message });
          else setFormError(issue.message);
        }
      } else setFormError(messageOf(error));
    }
  }

  return (
    <form noValidate onSubmit={(event) => void handleSubmit(onSubmit)(event)} className="grid gap-4">
      <FormField label="Nome" required error={errors.name?.message}>
        <Input autoComplete="off" placeholder="Ex.: mercado" maxLength={30} leading="#" {...register('name')} />
      </FormField>
      <FormField
        label="Categoria"
        description="Vinculada, ela aparece primeiro ao lançar naquela categoria. Livre, vale para qualquer uma."
      >
        <Controller
          control={control}
          name="categoryId"
          render={({ field }) => (
            <Select
              value={field.value === '' ? FREE : field.value}
              onValueChange={(value) => {
                field.onChange(value === FREE ? '' : value);
              }}
            >
              <SelectTrigger onBlur={field.onBlur}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={FREE}>Nenhuma (tag livre)</SelectItem>
                {options.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        />
      </FormField>
      <Controller
        control={control}
        name="color"
        render={({ field }) => <ColorPicker name="tag-cor" value={field.value} onChange={field.onChange} />}
      />
      <div className="flex items-center gap-3 text-sm">
        <span className="text-muted">Prévia</span>
        <TagPill tag={{ name: name.trim() || 'nova-tag', color }} />
      </div>
      <ErrorBox message={formError} />
      <DialogFooter>
        <DialogClose asChild>
          <Button variant="ghost">Cancelar</Button>
        </DialogClose>
        <Button type="submit" loading={create.isPending || update.isPending || unlink.isPending}>
          {tag ? 'Salvar alterações' : 'Criar tag'}
        </Button>
      </DialogFooter>
    </form>
  );
}

// ---------------------------------------------------------------- remover

function RemoveTagDialog({
  tag,
  usage,
  onOpenChange,
}: {
  tag: Tag | null;
  /** `null` enquanto o uso ainda não foi contado (ou a contagem falhou). */
  usage: number | null;
  onOpenChange: (open: boolean) => void;
}) {
  const remove = useRemoveTag();
  const [error, setError] = useState<string | null>(null);

  async function confirm() {
    if (!tag) return;
    setError(null);
    try {
      await remove.mutateAsync(tag.id);
      toast({ title: 'Tag removida', description: `#${tag.name} saiu da sua lista.` });
      onOpenChange(false);
    } catch (e) {
      setError(messageOf(e));
    }
  }

  return (
    <Dialog
      open={tag !== null}
      onOpenChange={(open) => {
        if (!open) setError(null);
        onOpenChange(open);
      }}
    >
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle>Remover #{tag?.name}?</DialogTitle>
          <DialogDescription>
            {usage === null
              ? 'Os lançamentos que usam esta tag ficam sem ela.'
              : usage > 0
                ? `Ela sai ${usage === 1 ? 'do lançamento que a usa' : `dos ${usage} lançamentos que a usam`}. Os lançamentos continuam, só ficam sem essa etiqueta.`
                : 'Ela ainda não foi usada em nenhum lançamento.'}
          </DialogDescription>
        </DialogHeader>
        <ErrorBox message={error} />
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="ghost">Cancelar</Button>
          </DialogClose>
          <Button variant="danger" loading={remove.isPending} onClick={() => void confirm()}>
            Remover tag
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function TagsSkeleton() {
  return (
    <div className="grid gap-4 lg:grid-cols-2" aria-busy aria-label="Carregando tags">
      {Array.from({ length: 4 }, (_, i) => (
        <Card key={i} className="flex flex-col gap-3 p-4">
          <Skeleton className="h-5 w-1/3" />
          <Skeleton className="h-7 w-24 rounded-full" />
          <Skeleton className="h-7 w-32 rounded-full" />
        </Card>
      ))}
    </div>
  );
}
