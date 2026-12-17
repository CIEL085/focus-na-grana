import { LogOut } from 'lucide-react';

import { cn, Tooltip } from '@/components/ui';

import { useAuth } from './auth-context';

/** "Sair" no rodapé da sidebar. Só é renderizado no modo api (precisa do AuthProvider). */
export function SidebarSignOut({ collapsed }: { collapsed: boolean }) {
  const { signOut } = useAuth();
  return (
    <Tooltip content="Sair" side="right" disabled={!collapsed}>
      <button
        type="button"
        aria-label="Sair"
        onClick={() => {
          void signOut().catch(() => undefined);
        }}
        className={cn(
          'text-muted hover:bg-primary/6 hover:text-primary flex h-10 w-full items-center gap-3 rounded-input text-sm font-medium transition-colors',
          collapsed ? 'justify-center' : 'px-3',
        )}
      >
        <LogOut aria-hidden className="size-5" />
        {collapsed ? null : <span>Sair</span>}
      </button>
    </Tooltip>
  );
}
