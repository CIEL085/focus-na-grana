import { Plus, Search } from 'lucide-react';
import { Link } from 'react-router';

import { BrandMark, Button, IconButton, Kbd } from '@/components/ui';

import { MonthSwitcher } from './MonthSwitcher';
import { ThemeMenu, ThemeSwitcher } from './ThemeSwitcher';

interface TopbarProps {
  onOpenSearch: () => void;
  onQuickAdd: () => void;
}

const isMac = typeof navigator !== 'undefined' && /mac|iphone|ipad/i.test(navigator.userAgent);

export function Topbar({ onOpenSearch, onQuickAdd }: TopbarProps) {
  return (
    <header className="border-border/70 bg-canvas/80 sticky top-0 z-30 border-b pt-[env(safe-area-inset-top)] backdrop-blur-md">
      <div className="mx-auto flex h-16 w-full max-w-7xl items-center gap-2 px-[max(1rem,env(safe-area-inset-left))] sm:gap-3 sm:px-6 lg:px-8">
        {/* Celular: a marca fica no topo, já que não há sidebar */}
        <Link
          to="/"
          aria-label="Focus na Grana, ir para o Dashboard"
          className="text-brand-500 rounded-input sm:hidden"
        >
          <BrandMark className="size-7" />
        </Link>

        <MonthSwitcher className="mx-auto sm:mx-0" />

        <div className="ml-auto flex items-center gap-1 sm:gap-2">
          {/* Tablet/desktop: campo de busca falso que abre a paleta */}
          <button
            type="button"
            onClick={onOpenSearch}
            className="border-border bg-surface text-muted hover:border-primary/25 hover:text-primary hidden h-9 w-56 items-center gap-2 rounded-input border px-3 text-sm transition-colors md:flex lg:w-72"
          >
            <Search aria-hidden className="size-4 shrink-0" />
            <span className="flex-1 text-left">Buscar…</span>
            <span className="flex items-center gap-1" aria-hidden>
              <Kbd>{isMac ? '⌘' : 'Ctrl'}</Kbd>
              <Kbd>K</Kbd>
            </span>
          </button>
          <IconButton label="Buscar" className="md:hidden" onClick={onOpenSearch}>
            <Search aria-hidden />
          </IconButton>

          <div className="hidden sm:block">
            <ThemeSwitcher />
          </div>
          <div className="sm:hidden">
            <ThemeMenu />
          </div>

          {/* Celular usa o botão flutuante; tablet, o ícone; desktop, o botão com texto */}
          <IconButton
            label="Lançamento rápido"
            variant="primary"
            size="sm"
            onClick={onQuickAdd}
            className="hidden sm:inline-flex lg:hidden"
          >
            <Plus aria-hidden />
          </IconButton>
          <Button size="sm" icon={<Plus aria-hidden />} onClick={onQuickAdd} className="hidden lg:inline-flex">
            Lançar
          </Button>
        </div>
      </div>
    </header>
  );
}
