import { useQueryClient } from '@tanstack/react-query';
import type { Session } from '@supabase/supabase-js';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { getSupabase } from '@/services/api/client';

import { AuthContext, type AuthContextValue } from './auth-context';
import { shouldClearCache } from './auth-logic';

interface AuthState {
  loaded: boolean;
  session: Session | null;
  recovery: boolean;
  leftOnPurpose: boolean;
}

/**
 * Sessão do Supabase para o app todo. Só é montado no modo api (ver `providers.tsx`): no modo demonstração
 * `getSupabase()` lançaria por falta de variáveis.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [state, setState] = useState<AuthState>({
    loaded: false,
    session: null,
    recovery: false,
    leftOnPurpose: false,
  });
  // undefined = ainda não leu a sessão; depois guarda o id de quem está logado (ou null)
  const lastUserId = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    const { auth } = getSupabase();

    function apply(session: Session | null, recovery?: boolean) {
      const userId = session?.user.id ?? null;
      if (shouldClearCache(lastUserId.current, userId)) queryClient.clear();
      lastUserId.current = userId;
      setState((prev) => ({
        loaded: true,
        session,
        recovery: session ? (recovery ?? prev.recovery) : false,
        leftOnPurpose: session ? false : prev.leftOnPurpose,
      }));
    }

    // Dentro do callback só se atualiza estado: chamar o Supabase aqui pode travar (aviso da documentação)
    const { data } = auth.onAuthStateChange((event, session) => {
      apply(session, event === 'PASSWORD_RECOVERY' ? true : undefined);
    });
    void auth.getSession().then(({ data: { session } }) => {
      if (lastUserId.current === undefined) apply(session);
    });
    return () => {
      data.subscription.unsubscribe();
    };
  }, [queryClient]);

  const value = useMemo<AuthContextValue>(
    () => ({
      status: !state.loaded ? 'loading' : state.session ? 'signed-in' : 'signed-out',
      session: state.session,
      user: state.session?.user ?? null,
      recovery: state.recovery,
      leftOnPurpose: state.leftOnPurpose,
      signOut: async () => {
        setState((prev) => ({ ...prev, leftOnPurpose: true }));
        // 'local': só este aparelho (o padrão 'global' derrubaria a conta em todos) e funciona até com a conta já apagada
        const { error } = await getSupabase().auth.signOut({ scope: 'local' });
        if (error) throw error;
      },
    }),
    [state],
  );

  return <AuthContext value={value}>{children}</AuthContext>;
}
