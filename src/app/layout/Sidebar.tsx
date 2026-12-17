import { PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { motion } from 'motion/react';
import { Link, NavLink, useLocation } from 'react-router';

import { BrandMark, cn, springs, Tooltip } from '@/components/ui';
import { SidebarSignOut } from '@/features/auth/SidebarSignOut';
import { isApiMode } from '@/services/config';
import { useReducedMotionEffective } from '@/stores/ui-preferences';

import { matchesNavItem, navGroups } from './nav-items';

interface SidebarProps {
  collapsed: boolean;
  onToggle: () => void;
  /** Tablet expandido: a sidebar flutua sobre o conteúdo. */
  overlay: boolean;
  onNavigate: () => void;
}

export function Sidebar({ collapsed, onToggle, overlay, onNavigate }: SidebarProps) {
  const { pathname } = useLocation();
  const reduced = useReducedMotionEffective();

  return (
    <aside
      aria-label="Menu principal"
      data-collapsed={collapsed || undefined}
      className={cn(
        'border-border bg-surface fixed inset-y-0 left-0 z-40 hidden flex-col border-r sm:flex',
        'pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)]',
        collapsed ? 'w-19' : 'w-64',
        overlay && 'shadow-elevated',
        !reduced && 'transition-[width] duration-250 ease-[cubic-bezier(0.16,1,0.3,1)]',
      )}
    >
      <div className={cn('flex h-16 shrink-0 items-center gap-3', collapsed ? 'justify-center px-0' : 'px-5')}>
        <Link
          to="/"
          onClick={onNavigate}
          className="text-brand-500 flex items-center gap-2.5 rounded-input"
          aria-label="Focus na Grana, ir para o Dashboard"
        >
          <BrandMark className="size-8 shrink-0" />
          {collapsed ? null : (
            <span className="font-display text-primary text-[17px] leading-none font-semibold tracking-[-0.01em] whitespace-nowrap">
              Focus na Grana
            </span>
          )}
        </Link>
      </div>

      <nav aria-label="Telas" className="flex-1 overflow-x-hidden overflow-y-auto px-3 pt-2 pb-4">
        {navGroups.map((group, index) => (
          <div key={group.label} className={cn(index > 0 && 'mt-5')}>
            {collapsed ? (
              index > 0 ? (
                <div aria-hidden className="bg-border mx-auto mb-3 h-px w-8" />
              ) : null
            ) : (
              <p className="text-muted mb-1.5 px-3 text-[11px] font-medium tracking-[0.04em] uppercase">
                {group.label}
              </p>
            )}
            <ul className="flex flex-col gap-0.5">
              {group.items.map((item) => {
                const active = matchesNavItem(pathname, item);
                const Icon = item.icon;
                return (
                  <li key={item.to}>
                    <Tooltip content={item.label} side="right" disabled={!collapsed}>
                      <NavLink
                        to={item.to}
                        end={item.to === '/'}
                        onClick={onNavigate}
                        className={cn(
                          'group relative flex h-10 items-center gap-3 rounded-input text-sm font-medium',
                          collapsed ? 'justify-center px-0' : 'px-3',
                          active ? 'text-primary' : 'text-muted hover:bg-primary/6 hover:text-primary',
                          'transition-colors duration-150',
                        )}
                      >
                        {active ? (
                          <motion.span
                            aria-hidden
                            layoutId="sidebar-ativo"
                            transition={springs.snappy}
                            className="bg-brand-500/12 absolute inset-0 rounded-input"
                          />
                        ) : null}
                        <Icon
                          aria-hidden
                          className={cn('relative size-5 shrink-0', active && 'text-brand-text')}
                          strokeWidth={active ? 2.25 : 2}
                        />
                        <span className={cn('relative truncate', collapsed && 'sr-only')}>{item.label}</span>
                      </NavLink>
                    </Tooltip>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="border-border flex flex-col gap-0.5 border-t p-3">
        {isApiMode ? <SidebarSignOut collapsed={collapsed} /> : null}
        <Tooltip content="Expandir menu" side="right" disabled={!collapsed}>
          <button
            type="button"
            onClick={onToggle}
            aria-expanded={!collapsed}
            aria-label={collapsed ? 'Expandir menu' : 'Recolher menu'}
            className={cn(
              'text-muted hover:bg-primary/6 hover:text-primary flex h-10 w-full items-center gap-3 rounded-input text-sm font-medium transition-colors',
              collapsed ? 'justify-center' : 'px-3',
            )}
          >
            {collapsed ? (
              <PanelLeftOpen aria-hidden className="size-5" />
            ) : (
              <PanelLeftClose aria-hidden className="size-5" />
            )}
            {collapsed ? null : <span>Recolher</span>}
          </button>
        </Tooltip>
      </div>
    </aside>
  );
}
