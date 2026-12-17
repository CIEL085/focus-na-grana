/** Lógica pura da autenticação (Fase 2, Etapa 2): redirecionamento, guard, formulários e mensagens de erro. */
import { z } from 'zod';

export const MIN_PASSWORD_LENGTH = 8;
// 72 bytes é o limite do bcrypt usado pelo Supabase; acima disso a senha seria cortada em silêncio.
const MAX_PASSWORD_LENGTH = 72;

// -------------------------------------------------------------- voltar

/**
 * Valida o `?voltar=` do login: só caminho interno. Rejeita `//host`, `/\host` (o navegador trata `\` como `/`),
 * URLs absolutas e caracteres de controle (open redirect). Qualquer coisa inválida vira `/`.
 */
export function safeRedirectPath(value: string | null | undefined): string {
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) return '/';
  // eslint-disable-next-line no-control-regex -- justamente para barrar caracteres de controle
  if (/[\u0000-\u001f\u007f]/.test(value)) return '/';
  return value;
}

/** `/entrar` com o caminho de origem em `voltar` (a home não precisa voltar para si mesma). */
export function loginPathFor(from: string): string {
  const safe = safeRedirectPath(from);
  return safe === '/' ? '/entrar' : `/entrar?voltar=${encodeURIComponent(safe)}`;
}

// --------------------------------------------------------------- guard

export type AuthStatus = 'loading' | 'signed-in' | 'signed-out';

/**
 * - `app`: rotas do app, exigem sessão.
 * - `guest`: entrar, cadastro e esqueci a senha; quem já está logado vai embora.
 * - `recovery`: redefinir senha; a sessão de recuperação é uma sessão, então não expulsa ninguém.
 */
export type GuardKind = 'app' | 'guest' | 'recovery';

export interface GuardInput {
  apiMode: boolean;
  status: AuthStatus;
  kind: GuardKind;
  /** Caminho + busca de onde a pessoa está (para voltar depois do login). */
  from: string;
  /** Valor cru de `?voltar=` da URL atual. */
  voltar: string | null;
  /** A pessoa clicou em "Sair": não precisa guardar a tela para voltar. */
  leftOnPurpose: boolean;
}

export type GuardDecision = { type: 'allow' } | { type: 'wait' } | { type: 'redirect'; to: string };

export function decideGuard({ apiMode, status, kind, from, voltar, leftOnPurpose }: GuardInput): GuardDecision {
  // Modo demonstração: sem login. O app abre, as telas de auth não existem.
  if (!apiMode) return kind === 'app' ? { type: 'allow' } : { type: 'redirect', to: '/' };
  if (status === 'loading') return { type: 'wait' };
  if (kind === 'recovery') return { type: 'allow' };
  if (kind === 'app') {
    if (status === 'signed-in') return { type: 'allow' };
    return { type: 'redirect', to: leftOnPurpose ? '/entrar' : loginPathFor(from) };
  }
  return status === 'signed-in' ? { type: 'redirect', to: safeRedirectPath(voltar) } : { type: 'allow' };
}

/** Trocou de pessoa (ou saiu): o cache do TanStack Query não pode vazar para a próxima conta. */
export function shouldClearCache(previousUserId: string | null | undefined, nextUserId: string | null): boolean {
  return previousUserId !== undefined && previousUserId !== nextUserId;
}

// --------------------------------------------------------- formulários

const emailField = z
  .string()
  .trim()
  .min(1, 'Informe seu e-mail.')
  .pipe(z.email('Esse e-mail não parece certo. Confira e tente de novo.'))
  .transform((email) => email.toLowerCase());

const newPasswordField = z
  .string()
  .min(MIN_PASSWORD_LENGTH, `A senha precisa ter pelo menos ${String(MIN_PASSWORD_LENGTH)} caracteres.`)
  .max(MAX_PASSWORD_LENGTH, `A senha pode ter no máximo ${String(MAX_PASSWORD_LENGTH)} caracteres.`);

const samePasswords = (v: { password: string; confirm: string }) => v.password === v.confirm;
const mismatch = { path: ['confirm'], error: 'As senhas não são iguais.' };

/** No login não se exige 8 caracteres: quem tem conta antiga ainda precisa conseguir entrar. */
export const loginSchema = z.object({ email: emailField, password: z.string().min(1, 'Informe sua senha.') });
export const magicLinkSchema = z.object({ email: emailField });
export const forgotPasswordSchema = z.object({ email: emailField });
export const signUpSchema = z
  .object({ email: emailField, password: newPasswordField, confirm: z.string().min(1, 'Repita a senha.') })
  .refine(samePasswords, mismatch);
export const resetPasswordSchema = z
  .object({ password: newPasswordField, confirm: z.string().min(1, 'Repita a senha.') })
  .refine(samePasswords, mismatch);

export type LoginValues = z.input<typeof loginSchema>;
export type MagicLinkValues = z.input<typeof magicLinkSchema>;
export type ForgotPasswordValues = z.input<typeof forgotPasswordSchema>;
export type SignUpValues = z.input<typeof signUpSchema>;
export type ResetPasswordValues = z.input<typeof resetPasswordSchema>;

// ------------------------------------------------------ excluir conta

export const DELETE_CONFIRM_WORD = 'EXCLUIR';

export const isDeleteConfirmed = (text: string) => text.trim().toUpperCase() === DELETE_CONFIRM_WORD;

// -------------------------------------------------------------- erros

const FALLBACK = 'Não deu certo agora. Tente de novo em instantes.';

/** Traduz o erro do Supabase Auth (pelo `code`, que é estável) sem expor texto técnico. */
export function authErrorMessage(error: {
  code?: string | undefined;
  status?: number | undefined;
  name?: string;
}): string {
  switch (error.code) {
    case 'invalid_credentials':
      return 'E-mail ou senha incorretos.';
    case 'email_not_confirmed':
      return 'Confirme seu e-mail antes de entrar. Procure a mensagem na sua caixa de entrada.';
    case 'user_already_exists':
    case 'email_exists':
      return 'Já existe uma conta com esse e-mail. Tente entrar ou recuperar a senha.';
    case 'weak_password':
      return 'Essa senha é fraca demais. Misture letras, números e símbolos.';
    case 'same_password':
      return 'A nova senha precisa ser diferente da atual.';
    case 'over_request_rate_limit':
    case 'over_email_send_rate_limit':
    case 'over_sms_send_rate_limit':
      return 'Muitas tentativas seguidas. Espere um pouco e tente de novo.';
    case 'otp_expired':
      return 'Esse link venceu ou já foi usado. Peça um novo.';
    case 'signup_disabled':
    case 'email_provider_disabled':
      return 'Novos cadastros estão desligados no momento.';
    case 'user_banned':
      return 'Essa conta está bloqueada.';
    case 'session_not_found':
    case 'session_expired':
    case 'refresh_token_not_found':
      return 'Sua sessão acabou. Entre de novo.';
    default:
      // supabase-js usa status 0 / AuthRetryableFetchError quando não consegue falar com o servidor
      if (error.status === 0 || error.name === 'AuthRetryableFetchError') {
        return 'Sem conexão com o servidor. Confira a internet e tente de novo.';
      }
      return FALLBACK;
  }
}
