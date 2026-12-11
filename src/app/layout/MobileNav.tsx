import { Ellipsis } from 'lucide-react';
import { motion } from 'motion/react';
import { useState } from 'react';
import { NavLink, useLocation } from 'react-router';

import {
  BottomSheet,
  BottomSheetContent,
  cn,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  springs,
} from '@/components/ui';

import { matchesNavItem, mobileMoreItems, mobilePrimaryItems } from './nav-items';

const itemClasses =
  'relative flex h-full flex-1 flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors duration-150';

function ActivePill() {
  return (
    <motion.span
      aria-hidden
      layoutId="barra-inferior-ativo"
      transition={springs.snappy}
      className="bg-brand-500/14 absolute top-2 h-8 w-14 rounded-chip"
    />
  );
}

/** Barra inferior do celular: 4 atalhos + "Mais" (abre as outras telas numa folha). */
export function MobileNav() {
  const { pathname } = useLocation();
  const [moreOpen, setMoreOpen] = useState(false);
  const moreActive = mobileMoreItems.some((item) => matchesNavItem(pathname, item));

  return (
    <>
      <nav
        aria-label="Menu principal"
        className="border-border/70 bg-canvas/90 fixed inset-x-0 bottom-0 z-40 border-t pb-[env(safe-area-inset-bottom)] backdrop-blur-md sm:hidden"
      >
        <ul className="flex h-16 items-stretch px-[env(safe-area-inset-left)]">
          {mobilePrimaryItems.map((item) => {
            const active = matchesNavItem(pathname, item);
            const Icon = item.icon;
            return (
              <li key={item.to} className="flex flex-1">
                <NavLink
                  to={item.to}
                  end={item.to === '/'}
                  className={cn(itemClasses, active ? 'text-primary' : 'text-muted')}
                >
                  {active ? <ActivePill /> : null}
                  <Icon aria-hidden className={cn('relative mt-1 size-5', active && 'text-brand-text')} />
                  <span className="relative">{item.label}</span>
                </NavLink>
              </li>
            );
          })}
          <li className="flex flex-1">
            <button
              type="button"
              aria-haspopup="dialog"
              aria-expanded={moreOpen}
              onClick={() => {
                setMoreOpen(true);
              }}
              className={cn(itemClasses, moreActive ? 'text-primary' : 'text-muted')}
            >
              {moreActive ? <ActivePill /> : null}
              <Ellipsis aria-hidden className={cn('relative mt-1 size-5', moreActive && 'text-brand-text')} />
              <span className="relative">Mais</span>
            </button>
          </li>
        </ul>
      </nav>

      <BottomSheet open={moreOpen} onOpenChange={setMoreOpen}>
        <BottomSheetContent>
          <DialogHeader className="mb-4">
            <DialogTitle>Mais telas</DialogTitle>
            <DialogDescription className="sr-only">Escolha uma tela para abrir.</DialogDescription>
          </DialogHeader>
          <ul className="grid grid-cols-3 gap-2 overflow-y-auto pb-2">
            {mobileMoreItems.map((item) => {
              const active = matchesNavItem(pathname, item);
              const Icon = item.icon;
              return (
                <li key={item.to}>
                  <NavLink
                    to={item.to}
                    onClick={() => {
                      setMoreOpen(false);
                    }}
                    className={cn(
                      'flex h-22 flex-col items-center justify-center gap-2 rounded-card border px-2 text-center text-xs font-medium transition-colors',
                      active
                        ? 'border-brand-500/60 bg-brand-500/10 text-primary'
                        : 'border-border bg-surface text-primary active:bg-primary/6',
                    )}
                  >
                    <Icon aria-hidden className={cn('size-5', active ? 'text-brand-text' : 'text-muted')} />
                    <span className="leading-tight">{item.label}</span>
                  </NavLink>
                </li>
              );
            })}
          </ul>
        </BottomSheetContent>
      </BottomSheet>
    </>
  );
}
