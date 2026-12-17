import type { Session, User } from '@supabase/supabase-js';
import { createContext, useContext } from 'react';

import type { AuthStatus } from './auth-logic';

export interface AuthContextValue {
  status: AuthStatus;
  session: Session | null;
  user: User | null;
  /** Chegou por um link de "esqueci a senha" (evento PASSWORD_RECOVERY): pode escolher a nova senha. */
  recovery: boolean;
  /** A pessoa saiu clicando em "Sair" (e não porque a sessão expirou). */
  leftOnPurpose: boolean;
  /** Encerra a sessão só neste aparelho; o cache do app é limpo pelo provedor. */
  signOut: () => Promise<void>;
}

/** `null` fora do modo api: no modo demonstração não existe provedor de sessão. */
export const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth só existe no modo api, dentro do <AuthProvider>');
  return ctx;
}
