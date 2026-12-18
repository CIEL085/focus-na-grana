import { createBrowserRouter, Navigate, type RouteObject } from 'react-router';

import { RootLayout } from '@/app/layout/RootLayout';
import { NotFoundPage } from '@/app/NotFoundPage';
import { RouteLoading } from '@/app/RouteLoading';
import { RequireAuth } from '@/features/auth/RequireAuth';
import { isApiMode } from '@/services/config';

/**
 * Telas de autenticação (Fase 2): só existem no modo api. No modo demonstração os endereços
 * redirecionam para a home e nenhum código do Supabase é carregado.
 */
const authRoutes: RouteObject[] = isApiMode
  ? [
      {
        element: <RequireAuth kind="guest" />,
        HydrateFallback: RouteLoading,
        children: [
          { path: 'entrar', lazy: async () => ({ Component: (await import('@/features/auth/LoginPage')).LoginPage }) },
          {
            path: 'cadastro',
            lazy: async () => ({ Component: (await import('@/features/auth/SignUpPage')).SignUpPage }),
          },
          {
            path: 'esqueci-senha',
            lazy: async () => ({ Component: (await import('@/features/auth/ForgotPasswordPage')).ForgotPasswordPage }),
          },
        ],
      },
      {
        element: <RequireAuth kind="recovery" />,
        HydrateFallback: RouteLoading,
        children: [
          {
            path: 'redefinir-senha',
            lazy: async () => ({ Component: (await import('@/features/auth/ResetPasswordPage')).ResetPasswordPage }),
          },
        ],
      },
    ]
  : ['entrar', 'cadastro', 'esqueci-senha', 'redefinir-senha'].map((path) => ({
      path,
      element: <Navigate to="/" replace />,
    }));

/** Mapa de telas (§3). Cada etapa troca o placeholder pela página da feature. */
export const router = createBrowserRouter([
  ...authRoutes,
  {
    // No modo api exige sessão; no mock o guard deixa passar (decideGuard).
    element: <RequireAuth kind="app" />,
    HydrateFallback: RouteLoading,
    children: [
      {
        path: '/',
        element: <RootLayout />,
        children: [
          {
            index: true,
            lazy: async () => ({ Component: (await import('@/features/dashboard/DashboardPage')).DashboardPage }),
          },
          {
            path: 'cartoes',
            lazy: async () => ({ Component: (await import('@/features/cards/CardsPage')).CardsPage }),
          },
          {
            path: 'cartoes/:id',
            lazy: async () => ({ Component: (await import('@/features/cards/CardDetailPage')).CardDetailPage }),
          },
          { path: 'fixas', lazy: async () => ({ Component: (await import('@/features/fixed/FixedPage')).FixedPage }) },
          {
            path: 'variaveis',
            lazy: async () => ({ Component: (await import('@/features/variable/VariablePage')).VariablePage }),
          },
          {
            path: 'ganhos',
            lazy: async () => ({ Component: (await import('@/features/income/IncomePage')).IncomePage }),
          },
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
          {
            path: 'importar-extrato',
            lazy: async () => ({
              Component: (await import('@/features/automations/StatementImportPage')).StatementImportPage,
            }),
          },
          ...(import.meta.env.DEV
            ? [
                {
                  path: 'dev/ui',
                  lazy: async () => ({ Component: (await import('@/features/dev/UiShowcasePage')).UiShowcasePage }),
                },
              ]
            : []),
          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
  },
]);
