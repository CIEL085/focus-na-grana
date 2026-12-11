import { CornerDownLeft, Search } from 'lucide-react';
import { useEffect, useId, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';

import { cn, Dialog, DialogContent, DialogDescription, DialogTitle, Kbd } from '@/components/ui';

import { matchesNavItem, navItems } from './nav-items';

function normalize(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/**
 * Busca global (Ctrl/⌘ K ou "/"). Por enquanto encontra e abre telas; nas próximas etapas
 * passa a buscar lançamentos, cartões e metas pelos services.
 */
export function CommandPalette({ open, onOpenChange }: CommandPaletteProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        size="md"
        hideClose
        className="top-[max(1rem,10dvh)] max-h-[min(32rem,80dvh)] translate-y-0 overflow-hidden p-0"
      >
        {/* Monta só quando abre: a busca recomeça vazia a cada abertura */}
        {open ? (
          <PaletteBody
            onDone={() => {
              onOpenChange(false);
            }}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function PaletteBody({ onDone }: { onDone: () => void }) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const listId = useId();

  const results = useMemo(() => {
    const q = normalize(query);
    if (!q) return navItems;
    return navItems.filter((item) => normalize(`${item.label} ${item.keywords}`).includes(q));
  }, [query]);

  const safeIndex = Math.min(activeIndex, Math.max(results.length - 1, 0));
  const active = results[safeIndex];
  const activeId = active ? `${listId}-${active.to}` : undefined;

  // O foco fica no campo (aria-activedescendant); a lista rola até a opção ativa
  useEffect(() => {
    if (activeId) document.getElementById(activeId)?.scrollIntoView({ block: 'nearest' });
  }, [activeId]);

  function go(to: string) {
    onDone();
    void navigate(to);
  }

  return (
    <div className="flex max-h-[inherit] flex-col">
      <DialogTitle className="sr-only">Buscar</DialogTitle>
      <DialogDescription className="sr-only">
        Digite para encontrar uma tela e aperte Enter para abrir.
      </DialogDescription>
      <div className="border-border flex items-center gap-3 border-b px-4">
        <Search aria-hidden className="text-muted size-5 shrink-0" />
        <input
          autoFocus
          role="combobox"
          aria-expanded="true"
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={activeId}
          aria-label="Buscar telas"
          placeholder="Buscar telas…"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActiveIndex(0);
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setActiveIndex((safeIndex + 1) % Math.max(results.length, 1));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setActiveIndex((safeIndex - 1 + results.length) % Math.max(results.length, 1));
            } else if (e.key === 'Enter' && active) {
              e.preventDefault();
              go(active.to);
            }
          }}
          className="text-primary placeholder:text-muted h-14 min-w-0 flex-1 bg-transparent text-base outline-none"
        />
        <Kbd className="hidden sm:inline-flex">Esc</Kbd>
      </div>

      <ul id={listId} role="listbox" aria-label="Telas" className="min-h-0 flex-1 overflow-y-auto p-2">
        {results.map((item, index) => {
          const Icon = item.icon;
          const isActive = index === safeIndex;
          const isCurrent = matchesNavItem(pathname, item);
          return (
            <li
              key={item.to}
              id={`${listId}-${item.to}`}
              role="option"
              aria-selected={isActive}
              onMouseMove={() => {
                if (!isActive) setActiveIndex(index);
              }}
              onClick={() => {
                go(item.to);
              }}
              className={cn(
                'flex cursor-pointer items-center gap-3 rounded-input px-3 py-2.5 text-sm',
                isActive ? 'bg-primary/8 text-primary' : 'text-primary',
              )}
            >
              <span
                className={cn(
                  'flex size-8 shrink-0 items-center justify-center rounded-[10px]',
                  isActive ? 'bg-brand-500/14 text-brand-text' : 'bg-primary/6 text-muted',
                )}
              >
                <Icon aria-hidden className="size-4" />
              </span>
              <span className="flex-1 font-medium">{item.label}</span>
              {isCurrent ? <span className="text-muted text-xs">Você está aqui</span> : null}
              {isActive ? <CornerDownLeft aria-hidden className="text-muted size-4" /> : null}
            </li>
          );
        })}
        {results.length === 0 ? (
          <li className="text-muted px-3 py-10 text-center text-sm">Nenhuma tela encontrada para “{query.trim()}”.</li>
        ) : null}
      </ul>

      <div className="border-border text-muted hidden items-center gap-4 border-t px-4 py-2.5 text-xs sm:flex">
        <span className="flex items-center gap-1.5">
          <Kbd>↑</Kbd>
          <Kbd>↓</Kbd> navegar
        </span>
        <span className="flex items-center gap-1.5">
          <Kbd>Enter</Kbd> abrir
        </span>
      </div>
    </div>
  );
}
