import type { UseQueryResult } from '@tanstack/react-query';
import { Clock, Info, Search } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useState } from 'react';

import { FOX_POSES } from '@/components/mascot/fox-poses';
import {
  Badge,
  Button,
  Chip,
  cn,
  Dialog,
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  durations,
  easeOut,
  EmptyState,
  Input,
  Skeleton,
} from '@/components/ui';
import { LoadError } from '@/features/cards/card-bits';
import { ResponsiveDialogContent } from '@/features/cards/ResponsiveDialogContent';
import type { Tip } from '@/types/entities';

import {
  EDUCATIONAL_NOTICE,
  filterTips,
  paragraphs,
  readingMinutes,
  TILE_CLASS,
  TIP_LEVEL_LABEL,
  TIP_THEMES,
  tipLevel,
  tipThemes,
  type TipThemeId,
} from './tips-view';

function TipMeta({ tip }: { tip: Tip }) {
  const theme = tipThemes(tip)[0];
  const level = tipLevel(tip);
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      {theme ? <Badge>{theme.label}</Badge> : null}
      <Badge tone={level === 'basic' ? 'success' : 'info'}>{TIP_LEVEL_LABEL[level]}</Badge>
      <span className="text-muted inline-flex items-center gap-1 text-xs">
        <Clock aria-hidden className="size-3.5" />
        {readingMinutes(tip.body)} min de leitura
      </span>
    </span>
  );
}

/** Biblioteca: busca + filtro por tema + cards; o detalhe abre no diálogo. */
export function TipLibrary({
  query,
  onOpen,
}: {
  query: Pick<UseQueryResult<Tip[]>, 'data' | 'isError' | 'refetch'>;
  onOpen: (tip: Tip) => void;
}) {
  const [text, setText] = useState('');
  const [theme, setTheme] = useState<TipThemeId | null>(null);

  if (query.isError) return <LoadError what="as dicas" onRetry={() => void query.refetch()} />;
  if (!query.data) {
    return (
      <div aria-busy className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <span className="sr-only">Carregando as dicas…</span>
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} className="rounded-card h-44" />
        ))}
      </div>
    );
  }
  if (query.data.length === 0) {
    return (
      <EmptyState
        illustration={<img src={FOX_POSES.sleeping} alt="" className="w-36" />}
        title="A biblioteca está vazia por enquanto"
        description="Assim que houver dicas, elas aparecem aqui. Enquanto isso, os checklists e as calculadoras já funcionam."
      />
    );
  }

  const list = filterTips(query.data, { text, theme });
  const filtered = text.trim() !== '' || theme !== null;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-3">
        <label htmlFor="busca-dicas" className="sr-only">
          Buscar dicas
        </label>
        <Input
          id="busca-dicas"
          type="search"
          leading={<Search />}
          placeholder="Buscar por assunto, como juros, fatura ou reserva"
          value={text}
          onChange={(event) => {
            setText(event.target.value);
          }}
        />
        <div role="group" aria-label="Filtrar por tema" className="flex flex-wrap gap-1.5">
          <Chip
            size="sm"
            selected={theme === null}
            onSelectedChange={() => {
              setTheme(null);
            }}
          >
            Todos
          </Chip>
          {TIP_THEMES.map((t) => (
            <Chip
              key={t.id}
              size="sm"
              selected={theme === t.id}
              onSelectedChange={(on) => {
                setTheme(on ? t.id : null);
              }}
            >
              {t.label}
            </Chip>
          ))}
        </div>
        <p className="text-muted text-xs" aria-live="polite">
          {list.length === 1 ? '1 dica' : `${list.length} dicas`}
          {filtered ? ' encontradas' : ' na biblioteca'}
        </p>
      </div>

      {list.length === 0 ? (
        <EmptyState
          illustration={<img src={FOX_POSES.searching} alt="" className="w-32" />}
          title="Não achei nada com essa busca"
          description="Tente outra palavra ou escolha outro tema."
          action={
            <Button
              variant="secondary"
              onClick={() => {
                setText('');
                setTheme(null);
              }}
            >
              Limpar busca
            </Button>
          }
        />
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <AnimatePresence initial={false} mode="popLayout">
            {list.map((tip) => (
              <motion.li
                key={tip.id}
                layout
                initial={{ opacity: 0, scale: 0.97 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.97 }}
                transition={{ duration: durations.base, ease: easeOut }}
              >
                <button
                  type="button"
                  onClick={() => {
                    onOpen(tip);
                  }}
                  className={cn(TILE_CLASS, 'bg-surface shadow-card rounded-card gap-3 p-5')}
                >
                  <TipMeta tip={tip} />
                  <span className="font-display text-base leading-snug font-semibold text-balance">{tip.title}</span>
                  <span className="text-muted line-clamp-3 text-sm leading-relaxed">{tip.body}</span>
                </button>
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
      )}
    </div>
  );
}

/** Detalhe da dica (Dialog no desktop, BottomSheet no celular), com "veja também" do mesmo tema. */
export function TipDetailDialog({
  tip,
  open,
  all,
  onOpen,
  onOpenChange,
}: {
  tip: Tip | null;
  open: boolean;
  all: readonly Tip[];
  onOpen: (tip: Tip) => void;
  onOpenChange: (open: boolean) => void;
}) {
  const theme = tip ? tipThemes(tip)[0] : undefined;
  const related = tip && theme ? filterTips(all, { text: '', theme: theme.id }).filter((t) => t.id !== tip.id) : [];
  return (
    <Dialog open={open && tip !== null} onOpenChange={onOpenChange}>
      <ResponsiveDialogContent size="md">
        {tip ? (
          <>
            <DialogHeader>
              <TipMeta tip={tip} />
              <DialogTitle className="text-balance">{tip.title}</DialogTitle>
              <DialogDescription className="sr-only">Dica educativa</DialogDescription>
            </DialogHeader>
            <div className="flex flex-col gap-5">
              <div className="flex flex-col gap-3 text-[0.9375rem] leading-relaxed text-pretty">
                {paragraphs(tip.body).map((p, i) => (
                  <p key={i}>{p}</p>
                ))}
              </div>
              {related.length > 0 ? (
                <section aria-labelledby="veja-tambem" className="flex flex-col gap-2">
                  <h3 id="veja-tambem" className="text-muted text-xs font-semibold tracking-wide uppercase">
                    Veja também
                  </h3>
                  <ul className="flex flex-col gap-1">
                    {related.slice(0, 3).map((r) => (
                      <li key={r.id}>
                        <button
                          type="button"
                          onClick={() => {
                            onOpen(r);
                          }}
                          className="text-brand-text text-left text-sm font-medium underline-offset-4 hover:underline"
                        >
                          {r.title}
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}
              <p className="text-muted bg-primary/4 rounded-input flex items-start gap-2 px-3 py-2 text-xs">
                <Info aria-hidden className="mt-px size-3.5 shrink-0" />
                {EDUCATIONAL_NOTICE}
              </p>
            </div>
            <DialogFooter>
              <DialogClose asChild>
                <Button variant="secondary">Fechar</Button>
              </DialogClose>
            </DialogFooter>
          </>
        ) : null}
      </ResponsiveDialogContent>
    </Dialog>
  );
}
