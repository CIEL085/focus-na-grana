import { useReducedMotion } from '@/stores/ui-preferences';

/**
 * Classes de "aperto" de botões e chips (§6): hover 1.03, tap 0.97.
 * Some com animações reduzidas (sistema ou preferência do app).
 */
export function usePressableClasses(): string {
  const reduced = useReducedMotion();
  return reduced ? '' : 'hover:scale-[1.03] active:scale-[0.97] motion-reduce:hover:scale-100';
}

/**
 * Entrada de popovers (menus, selects, tooltips) com @starting-style: fade + leve escala.
 * Com animações reduzidas fica só o fade.
 */
export function usePopoverEnterClasses(): string {
  const reduced = useReducedMotion();
  return reduced
    ? 'transition-opacity duration-150 starting:opacity-0'
    : 'transition-[opacity,scale] duration-150 ease-out starting:scale-95 starting:opacity-0';
}
