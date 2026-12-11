import { createElement } from 'react';

import { iconFor } from '@/features/customize/category-icons';

/**
 * Ícone + cor do dado (categoria/conta) num círculo tingido. A cor é do usuário, não token de interface.
 * O nome Lucide guardado no dado vira componente pela lista única de Personalizar (nome desconhecido → ponto).
 */
export function EntityIcon({ icon, color, size = 'md' }: { icon: string; color: string; size?: 'sm' | 'md' }) {
  return (
    <span
      aria-hidden
      className={
        size === 'sm'
          ? 'grid size-7 shrink-0 place-items-center rounded-full'
          : 'grid size-9 shrink-0 place-items-center rounded-full'
      }
      style={{ backgroundColor: `color-mix(in oklab, ${color} 18%, transparent)`, color }}
    >
      {createElement(iconFor(icon), { className: size === 'sm' ? 'size-3.5' : 'size-4.5' })}
    </span>
  );
}
