import {
  ChartLine,
  CreditCard,
  HandCoins,
  LayoutDashboard,
  Lightbulb,
  Palette,
  Receipt,
  Settings,
  ShoppingBag,
  Sprout,
  Target,
  Wallet,
  type LucideIcon,
} from 'lucide-react';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Termos extras para a busca global (sem acento, minúsculos). */
  keywords: string;
}

export interface NavGroup {
  label: string;
  items: NavItem[];
}

/** As 12 telas da §3, agrupadas para a sidebar. */
export const navGroups: NavGroup[] = [
  {
    label: 'Visão geral',
    items: [
      { to: '/', label: 'Dashboard', icon: LayoutDashboard, keywords: 'inicio resumo painel kpi saldo' },
      { to: '/projecao', label: 'Projeção', icon: ChartLine, keywords: 'futuro cenarios simulador previsao' },
    ],
  },
  {
    label: 'Movimentações',
    items: [
      { to: '/variaveis', label: 'Variáveis', icon: ShoppingBag, keywords: 'gastos lancamentos despesas compras' },
      {
        to: '/fixas',
        label: 'Fixas e dívidas',
        icon: Receipt,
        keywords: 'contas recorrentes parcelamento financiamento',
      },
      { to: '/ganhos', label: 'Ganhos', icon: HandCoins, keywords: 'receitas salario renda freela' },
      { to: '/cartoes', label: 'Cartões', icon: CreditCard, keywords: 'credito fatura limite' },
    ],
  },
  {
    label: 'Patrimônio',
    items: [
      { to: '/carteira', label: 'Carteira', icon: Wallet, keywords: 'contas saldo banco dinheiro' },
      { to: '/investimentos', label: 'Investimentos', icon: Sprout, keywords: 'aplicacoes reserva tesouro cdb acoes' },
      { to: '/metas', label: 'Metas', icon: Target, keywords: 'objetivos sonhos guardar' },
    ],
  },
  {
    label: 'Mais',
    items: [
      { to: '/dicas', label: 'Dicas', icon: Lightbulb, keywords: 'educacao aprender calculadora' },
      { to: '/personalizar', label: 'Personalizar', icon: Palette, keywords: 'categorias tags cores icones' },
      { to: '/configuracoes', label: 'Configurações', icon: Settings, keywords: 'preferencias tema perfil mascote' },
    ],
  },
];

export const navItems: NavItem[] = navGroups.flatMap((g) => g.items);

/** Atalhos da barra inferior no celular (o resto vai para "Mais"). */
const MOBILE_PRIMARY = ['/', '/variaveis', '/cartoes', '/metas'];

export const mobilePrimaryItems: NavItem[] = MOBILE_PRIMARY.map((to) => {
  const item = navItems.find((i) => i.to === to);
  if (!item) throw new Error(`Item de navegação ausente: ${to}`);
  return item;
});

export const mobileMoreItems: NavItem[] = navItems.filter((i) => !MOBILE_PRIMARY.includes(i.to));

/** A rota pertence ao item? ("/" só casa exato; os demais casam também com sub-rotas, ex.: /cartoes/:id). */
export function matchesNavItem(pathname: string, item: NavItem): boolean {
  if (item.to === '/') return pathname === '/';
  return pathname === item.to || pathname.startsWith(`${item.to}/`);
}
