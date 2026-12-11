import { createBrowserRouter } from 'react-router';

import { RootLayout } from '@/app/layout/RootLayout';
import { PlaceholderPage } from '@/app/PlaceholderPage';
import { RouteLoading } from '@/app/RouteLoading';

/** Mapa de telas (§3). Cada etapa troca o placeholder pela página da feature. */
export const router = createBrowserRouter([
  {
    path: '/',
    element: <RootLayout />,
    HydrateFallback: RouteLoading,
    children: [
      {
        index: true,
        lazy: async () => ({ Component: (await import('@/features/dashboard/DashboardPage')).DashboardPage }),
      },
      { path: 'cartoes', lazy: async () => ({ Component: (await import('@/features/cards/CardsPage')).CardsPage }) },
      {
        path: 'cartoes/:id',
        lazy: async () => ({ Component: (await import('@/features/cards/CardDetailPage')).CardDetailPage }),
      },
      { path: 'fixas', lazy: async () => ({ Component: (await import('@/features/fixed/FixedPage')).FixedPage }) },
      {
        path: 'variaveis',
        lazy: async () => ({ Component: (await import('@/features/variable/VariablePage')).VariablePage }),
      },
      { path: 'ganhos', lazy: async () => ({ Component: (await import('@/features/income/IncomePage')).IncomePage }) },
      {
        path: 'projecao',
        lazy: async () => ({ Component: (await import('@/features/projection/ProjectionPage')).ProjectionPage }),
      },
      {
        path: 'carteira',
        lazy: async () => ({ Component: (await import('@/features/wallet/WalletPage')).WalletPage }),
      },
      {
        path: 'investimentos',
        lazy: async () => ({ Component: (await import('@/features/investments/InvestmentsPage')).InvestmentsPage }),
      },
      { path: 'metas', lazy: async () => ({ Component: (await import('@/features/goals/GoalsPage')).GoalsPage }) },
      {
        path: 'metas/:id',
        lazy: async () => ({ Component: (await import('@/features/goals/GoalDetailPage')).GoalDetailPage }),
      },
      { path: 'dicas', lazy: async () => ({ Component: (await import('@/features/tips/TipsPage')).TipsPage }) },
      {
        path: 'personalizar',
        lazy: async () => ({ Component: (await import('@/features/customize/CustomizePage')).CustomizePage }),
      },
      {
        path: 'configuracoes',
        lazy: async () => ({ Component: (await import('@/features/settings/SettingsPage')).SettingsPage }),
      },
      ...(import.meta.env.DEV
        ? [
            {
              path: 'dev/ui',
              lazy: async () => ({ Component: (await import('@/features/dev/UiShowcasePage')).UiShowcasePage }),
            },
            {
              path: 'dev/cartoes',
              lazy: async () => ({ Component: (await import('@/features/dev/CardComparePage')).CardComparePage }),
            },
          ]
        : []),
      { path: '*', element: <PlaceholderPage title="Página não encontrada" /> },
    ],
  },
]);
