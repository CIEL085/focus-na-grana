import {
  Banknote,
  Briefcase,
  Car,
  CircleDot,
  Gift,
  GraduationCap,
  HeartPulse,
  Home,
  Landmark,
  Laptop,
  Package,
  PiggyBank,
  Plane,
  Popcorn,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  Ticket,
  TrendingUp,
  Tv,
  UtensilsCrossed,
  Wallet,
  type LucideIcon,
} from 'lucide-react';

/**
 * Ícones (nome Lucide guardado no dado) que categorias e contas usam. Um mapa curto em vez do pacote inteiro.
 * shortcut: nome fora da lista cai no ponto genérico; ampliar quando a tela Personalizar (Etapa 4) tiver o seletor.
 */
const ICONS: Record<string, LucideIcon> = {
  Banknote,
  Briefcase,
  Car,
  Gift,
  GraduationCap,
  HeartPulse,
  Home,
  Landmark,
  Laptop,
  Package,
  PiggyBank,
  Plane,
  Popcorn,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  Ticket,
  TrendingUp,
  Tv,
  UtensilsCrossed,
  Wallet,
};

/** Ícone + cor do dado (categoria/conta) num círculo tingido. A cor é do usuário, não token de interface. */
export function EntityIcon({ icon, color, size = 'md' }: { icon: string; color: string; size?: 'sm' | 'md' }) {
  const Icon = ICONS[icon] ?? CircleDot;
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
      <Icon className={size === 'sm' ? 'size-3.5' : 'size-4.5'} />
    </span>
  );
}
