import { Archive, ArchiveRestore, ArrowDown, ArrowUp, GripVertical, MoreHorizontal, Pencil, Plus } from 'lucide-react';
import { Reorder, useDragControls } from 'motion/react';
import { useState } from 'react';

import { FOX_POSES } from '@/components/mascot/fox-poses';
import {
  Badge,
  Button,
  Card,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  EmptyState,
  IconButton,
  Skeleton,
  springs,
  toast,
} from '@/components/ui';
import { LoadError } from '@/features/cards/card-bits';
import { useArchiveCategory, useCategories, useReorderCategories, useUnarchiveCategory } from '@/services/queries';
import { useReducedMotionEffective } from '@/stores/ui-preferences';
import type { Category } from '@/types/entities';

import { CategoryIcon } from './CategoryVisuals';
import { inOrder, KIND_LABEL, messageOf, moveId } from './customize-view';

interface CategoriesPanelProps {
  onCreate: () => void;
  onEdit: (category: Category) => void;
}

/** Lista de categorias ativas (arrastar ou subir/descer pelo teclado) e as arquivadas, que podem voltar. */
export function CategoriesPanel({ onCreate, onEdit }: CategoriesPanelProps) {
  const list = useCategories({ includeArchived: true });
  const reorder = useReorderCategories();
  const archive = useArchiveCategory();
  const unarchive = useUnarchiveCategory();
  /** Ordem durante o arraste e até o serviço confirmar (evita a lista "voltar" por um instante). */
  const [localOrder, setLocalOrder] = useState<string[] | null>(null);
  const [announcement, setAnnouncement] = useState('');

  if (list.isPending) return <PanelSkeleton />;
  if (list.isError) return <LoadError what="suas categorias" onRetry={() => void list.refetch()} />;

  const active = list.data.filter((c) => !c.archived);
  const archived = list.data.filter((c) => c.archived);
  const savedIds = active.map((c) => c.id);
  const ordered = inOrder(active, localOrder ?? savedIds);

  async function persist(ids: string[]) {
    if (ids.join() === savedIds.join()) {
      setLocalOrder(null);
      return;
    }
    setLocalOrder(ids);
    try {
      await reorder.mutateAsync(ids);
    } catch (error) {
      toast({ tone: 'danger', title: 'Não deu para salvar a nova ordem', description: messageOf(error) });
    } finally {
      setLocalOrder(null);
    }
  }

  function move(category: Category, delta: number) {
    const ids = ordered.map((c) => c.id);
    const next = moveId(ids, category.id, delta);
    if (next.join() === ids.join()) return;
    setAnnouncement(`${category.name} agora está na posição ${next.indexOf(category.id) + 1} de ${next.length}.`);
    void persist(next);
  }

  async function toggleArchive(category: Category, toArchived: boolean) {
    try {
      if (toArchived) await archive.mutateAsync(category.id);
      else await unarchive.mutateAsync(category.id);
      toast({
        title: toArchived ? 'Categoria arquivada' : 'Categoria de volta',
        description: toArchived
          ? `${category.name} sai das listas de escolha, mas o histórico continua igualzinho.`
          : `${category.name} voltou para as listas.`,
        ...(toArchived && {
          action: {
            label: 'Desfazer',
            altText: `Desarquivar ${category.name}`,
            onClick: () => void toggleArchive(category, false),
          },
        }),
      });
    } catch (error) {
      toast({
        tone: 'danger',
        title: toArchived ? 'Não deu para arquivar agora' : 'Não deu para desarquivar agora',
        description: messageOf(error),
      });
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <p className="sr-only" aria-live="polite">
        {announcement}
      </p>
      {ordered.length === 0 ? (
        <Card>
          <EmptyState
            illustration={<img src={FOX_POSES.thinking} alt="" className="w-32" />}
            title="Nenhuma categoria ativa"
            description="Crie uma para começar a organizar seus lançamentos, ou traga de volta uma arquivada."
            action={
              <Button icon={<Plus />} onClick={onCreate}>
                Nova categoria
              </Button>
            }
          />
        </Card>
      ) : (
        <section aria-labelledby="categorias-ativas" className="flex flex-col gap-3">
          <header className="flex flex-wrap items-baseline justify-between gap-2 px-1">
            <h2 id="categorias-ativas" className="font-display text-lg font-semibold">
              Ativas <span className="text-muted tabular text-sm font-normal">({ordered.length})</span>
            </h2>
            <p className="text-muted text-xs">Arraste pela alça ou use as setas para mudar a ordem.</p>
          </header>
          <Card className="overflow-hidden">
            <Reorder.Group
              axis="y"
              values={ordered}
              onReorder={(next: Category[]) => {
                setLocalOrder(next.map((c) => c.id));
              }}
              className="divide-border divide-y"
            >
              {ordered.map((category, index) => (
                <CategoryRow
                  key={category.id}
                  category={category}
                  position={index}
                  total={ordered.length}
                  onDrop={() => void persist(localOrder ?? savedIds)}
                  onMove={(delta) => {
                    move(category, delta);
                  }}
                  onEdit={() => {
                    onEdit(category);
                  }}
                  onArchive={() => void toggleArchive(category, true)}
                />
              ))}
            </Reorder.Group>
          </Card>
        </section>
      )}

      {archived.length > 0 ? (
        <section aria-labelledby="categorias-arquivadas" className="flex flex-col gap-3">
          <header className="px-1">
            <h2 id="categorias-arquivadas" className="font-display text-lg font-semibold">
              Arquivadas <span className="text-muted tabular text-sm font-normal">({archived.length})</span>
            </h2>
            <p className="text-muted text-xs">Não aparecem para novos lançamentos, mas o histórico fica guardado.</p>
          </header>
          <Card>
            <ul className="divide-border divide-y">
              {archived.map((category) => (
                <li key={category.id} className="flex items-center gap-3 px-4 py-3">
                  <CategoryIcon icon={category.icon} color={category.color} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{category.name}</p>
                    <p className="text-muted truncate text-xs">{KIND_LABEL[category.kind]}</p>
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    icon={<ArchiveRestore />}
                    aria-label={`Desarquivar ${category.name}`}
                    onClick={() => void toggleArchive(category, false)}
                  >
                    <span className="hidden sm:inline">Desarquivar</span>
                  </Button>
                </li>
              ))}
            </ul>
          </Card>
        </section>
      ) : null}
    </div>
  );
}

interface CategoryRowProps {
  category: Category;
  position: number;
  total: number;
  onDrop: () => void;
  onMove: (delta: number) => void;
  onEdit: () => void;
  onArchive: () => void;
}

function CategoryRow({ category, position, total, onDrop, onMove, onEdit, onArchive }: CategoryRowProps) {
  const controls = useDragControls();
  const reduced = useReducedMotionEffective();
  const first = position === 0;
  const last = position === total - 1;

  return (
    <Reorder.Item
      value={category}
      dragListener={false}
      dragControls={controls}
      onDragEnd={onDrop}
      transition={reduced ? { duration: 0 } : springs.snappy}
      whileDrag={reduced ? { zIndex: 10 } : { zIndex: 10, scale: 1.02 }}
      className="bg-surface relative flex items-center gap-2 px-2 py-2.5 sm:gap-3 sm:px-3"
    >
      {/* Alça só para ponteiro; pelo teclado, os botões de subir/descer fazem o mesmo */}
      <span
        aria-hidden
        onPointerDown={(event) => {
          controls.start(event);
        }}
        className="text-muted hover:text-primary flex h-10 w-6 shrink-0 cursor-grab touch-none items-center justify-center active:cursor-grabbing"
      >
        <GripVertical className="size-4" />
      </span>
      <CategoryIcon icon={category.icon} color={category.color} />
      <div className="min-w-0 flex-1">
        <p className="flex min-w-0 items-center gap-2">
          <span className="truncate font-medium">{category.name}</span>
          <Badge className="hidden sm:inline-flex">{KIND_LABEL[category.kind]}</Badge>
        </p>
        <p className="text-muted truncate text-xs">
          <span className="sm:hidden">{KIND_LABEL[category.kind]} · </span>
          {category.description || 'Sem descrição'}
        </p>
      </div>
      <div className="flex shrink-0 items-center">
        {/* aria-disabled (e não disabled) para o foco não se perder quando a categoria chega na ponta */}
        <IconButton
          label={`Subir ${category.name}`}
          size="sm"
          aria-disabled={first || undefined}
          onClick={() => {
            if (!first) onMove(-1);
          }}
        >
          <ArrowUp />
        </IconButton>
        <IconButton
          label={`Descer ${category.name}`}
          size="sm"
          aria-disabled={last || undefined}
          onClick={(event) => {
            if (last) return;
            const el = event.currentTarget;
            onMove(1);
            // o React move este nó com insertBefore ao reordenar, e isso tira o foco dele
            requestAnimationFrame(() => {
              el.focus();
            });
          }}
        >
          <ArrowDown />
        </IconButton>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <IconButton label={`Mais ações de ${category.name}`} size="sm">
              <MoreHorizontal />
            </IconButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={onEdit}>
              <Pencil aria-hidden /> Editar
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={onArchive}>
              <Archive aria-hidden /> Arquivar
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </Reorder.Item>
  );
}

function PanelSkeleton() {
  return (
    <Card className="flex flex-col gap-3 p-4" aria-busy aria-label="Carregando categorias">
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="flex items-center gap-3">
          <Skeleton className="size-9 rounded-full" />
          <div className="flex flex-1 flex-col gap-1.5">
            <Skeleton className="h-4 w-1/3" />
            <Skeleton className="h-3 w-1/2" />
          </div>
        </div>
      ))}
    </Card>
  );
}
