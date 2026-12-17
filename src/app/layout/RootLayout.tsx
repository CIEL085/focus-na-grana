import { Plus } from 'lucide-react';
import { useEffect, useState, type CSSProperties } from 'react';
import { useLocation } from 'react-router';

import { cn, usePressableClasses } from '@/components/ui';
import { LocalImportOffer } from '@/features/import-local/LocalImportOffer';
import { isApiMode } from '@/services/config';
import { useReducedMotionEffective, useUiPreferences } from '@/stores/ui-preferences';

import { AmbientGradient } from './AmbientGradient';
import { CommandPalette } from './CommandPalette';
import { FoxSlot } from './FoxSlot';
import { MobileNav } from './MobileNav';
import { OfflineBanner } from './OfflineBanner';
import { matchesNavItem, navItems } from './nav-items';
import { PageTransition } from './PageTransition';
import { QuickAddDialog } from './QuickAddDialog';
import { OVERLAY_SELECTOR, resolveShortcut } from './shortcuts';
import { Sidebar } from './Sidebar';
import { Topbar } from './Topbar';
import { DESKTOP_QUERY, SIDEBAR_QUERY, useMediaQuery } from './use-media-query';

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
}

/**
 * Layout base (§3): sidebar recolhível (desktop/tablet), barra inferior (celular), topbar com mês,
 * busca e tema, área do Fox e transição entre páginas.
 */
export function RootLayout() {
  const { pathname } = useLocation();
  const isDesktop = useMediaQuery(DESKTOP_QUERY);
  const hasSidebar = useMediaQuery(SIDEBAR_QUERY);
  const reduced = useReducedMotionEffective();
  const pressable = usePressableClasses();

  const desktopCollapsed = useUiPreferences((s) => s.sidebarCollapsed);
  const setDesktopCollapsed = useUiPreferences((s) => s.setSidebarCollapsed);
  // Tablet: começa recolhida; expandir é temporário e flutua sobre o conteúdo
  const [tabletExpanded, setTabletExpanded] = useState(false);
  const collapsed = isDesktop ? desktopCollapsed : !tabletExpanded;
  // Só no tablet: no celular a sidebar e o scrim somem, e o inert travaria a página sem saída
  const overlay = hasSidebar && !isDesktop && tabletExpanded;

  const [searchOpen, setSearchOpen] = useState(false);
  const [quickAddOpen, setQuickAddOpen] = useState(false);

  // Atalhos globais (regras em shortcuts.ts): respeitam a sobreposição que estiver aberta
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const action = resolveShortcut(event, {
        typing: isTypingTarget(event.target),
        searchOpen,
        overlayOpen: document.querySelector(OVERLAY_SELECTOR) !== null,
      });
      if (action === null) return;
      if (action === 'collapse-sidebar') {
        setTabletExpanded(false);
        return;
      }
      event.preventDefault();
      if (action === 'open-search') setSearchOpen(true);
      else if (action === 'close-search') setSearchOpen(false);
      else setQuickAddOpen(true);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [searchOpen]);

  // Título da aba acompanha a tela
  useEffect(() => {
    const item = navItems.find((i) => matchesNavItem(pathname, i));
    document.title = item ? `${item.label} · Focus na Grana` : 'Focus na Grana';
  }, [pathname]);

  const style = { '--content-offset': collapsed || overlay ? '4.75rem' : '16rem' } as CSSProperties;

  return (
    <div style={style} className="min-h-dvh">
      <a
        href="#conteudo"
        inert={overlay}
        className="bg-brand-500 text-on-brand sr-only z-100 rounded-input px-4 py-2 text-sm font-semibold focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Pular para o conteúdo
      </a>

      <Sidebar
        collapsed={collapsed}
        overlay={overlay}
        onToggle={() => {
          if (isDesktop) setDesktopCollapsed(!desktopCollapsed);
          else setTabletExpanded((v) => !v);
        }}
        onNavigate={() => {
          setTabletExpanded(false);
        }}
      />
      {overlay ? (
        <div
          aria-hidden
          className="bg-scrim fixed inset-0 z-35 hidden backdrop-blur-[2px] sm:block"
          onClick={() => {
            setTabletExpanded(false);
          }}
        />
      ) : null}

      {/* Sidebar flutuante do tablet é modal: o resto da tela sai do foco e do leitor de tela */}
      <div
        inert={overlay}
        className={cn(
          'flex min-h-dvh flex-col sm:pl-(--content-offset)',
          !reduced && 'transition-[padding] duration-250 ease-[cubic-bezier(0.16,1,0.3,1)]',
        )}
      >
        <Topbar
          onOpenSearch={() => {
            setSearchOpen(true);
          }}
          onQuickAdd={() => {
            setQuickAddOpen(true);
          }}
        />
        <OfflineBanner />
        <main id="conteudo" tabIndex={-1} className="relative isolate flex-1 outline-none">
          <AmbientGradient />
          <div
            className={cn(
              'mx-auto w-full max-w-7xl px-[max(1rem,env(safe-area-inset-left))] py-6 sm:px-6 lg:px-8 lg:py-8',
              // Espaço para a barra inferior + botão flutuante (celular) e para o Fox (desktop)
              'pb-[calc(9rem+env(safe-area-inset-bottom))] sm:pb-36',
            )}
          >
            <PageTransition />
          </div>
        </main>
      </div>

      <MobileNav />

      <button
        type="button"
        aria-label="Lançamento rápido"
        onClick={() => {
          setQuickAddOpen(true);
        }}
        className={cn(
          'bg-brand-500 text-on-brand shadow-glow hover:bg-brand-400 active:bg-brand-600 fixed right-4 z-30 flex size-14 items-center justify-center rounded-full sm:hidden',
          'bottom-[calc(4rem+env(safe-area-inset-bottom)+0.75rem)] transition-[scale,background-color] duration-150',
          pressable,
        )}
      >
        <Plus aria-hidden className="size-6" strokeWidth={2.5} />
      </button>

      <FoxSlot />
      {isApiMode ? <LocalImportOffer /> : null}
      <CommandPalette open={searchOpen} onOpenChange={setSearchOpen} />
      <QuickAddDialog open={quickAddOpen} onOpenChange={setQuickAddOpen} />
    </div>
  );
}
