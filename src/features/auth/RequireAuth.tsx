import { useContext } from 'react';
import { Navigate, Outlet, useLocation, useSearchParams } from 'react-router';

import { RouteLoading } from '@/app/RouteLoading';
import { isApiMode } from '@/services/config';

import { AuthContext } from './auth-context';
import { decideGuard, type GuardKind } from './auth-logic';

/**
 * Guard de rota (layout route). Quem decide é `decideGuard` (função pura e testada):
 * `app` exige sessão, `guest` expulsa quem já entrou, `recovery` deixa passar.
 * No modo demonstração o contexto não existe e o app abre direto.
 */
export function RequireAuth({ kind }: { kind: GuardKind }) {
  const auth = useContext(AuthContext);
  const { pathname, search, hash } = useLocation();
  const [params] = useSearchParams();

  const decision = decideGuard({
    apiMode: isApiMode,
    status: auth?.status ?? 'loading',
    kind,
    from: `${pathname}${search}${hash}`,
    voltar: params.get('voltar'),
    leftOnPurpose: auth?.leftOnPurpose ?? false,
  });

  if (decision.type === 'wait') return <RouteLoading />;
  if (decision.type === 'redirect') return <Navigate to={decision.to} replace />;
  return <Outlet />;
}
