import { describe, expect, it } from 'vitest';

import {
  authErrorMessage,
  decideGuard,
  forgotPasswordSchema,
  isDeleteConfirmed,
  loginPathFor,
  loginSchema,
  resetPasswordSchema,
  safeRedirectPath,
  shouldClearCache,
  signUpSchema,
  type GuardInput,
} from './auth-logic';

describe('safeRedirectPath (?voltar=)', () => {
  it('aceita caminhos internos, com busca e hash', () => {
    expect(safeRedirectPath('/cartoes')).toBe('/cartoes');
    expect(safeRedirectPath('/cartoes/abc?mes=2026-12#topo')).toBe('/cartoes/abc?mes=2026-12#topo');
  });

  it('barra tudo que pode sair do site ou é inválido', () => {
    for (const bad of [
      '//evil.com',
      '/\\evil.com',
      'https://evil.com',
      'javascript:alert(1)',
      'cartoes',
      '/ok\nHeader: x',
      '/ok\u0000',
      '',
      null,
      undefined,
    ]) {
      expect(safeRedirectPath(bad)).toBe('/');
    }
  });

  it('loginPathFor guarda a origem, menos na home', () => {
    expect(loginPathFor('/metas?x=1')).toBe('/entrar?voltar=%2Fmetas%3Fx%3D1');
    expect(loginPathFor('/')).toBe('/entrar');
    expect(loginPathFor('//evil.com')).toBe('/entrar');
  });
});

describe('decideGuard', () => {
  const base: GuardInput = {
    apiMode: true,
    status: 'signed-out',
    kind: 'app',
    from: '/cartoes?mes=2026-12',
    voltar: null,
    leftOnPurpose: false,
  };
  const decide = (patch: Partial<GuardInput>) => decideGuard({ ...base, ...patch });

  it('modo demonstração: app abre sempre, telas de auth redirecionam para a home', () => {
    expect(decide({ apiMode: false, status: 'loading' })).toEqual({ type: 'allow' });
    expect(decide({ apiMode: false, kind: 'guest' })).toEqual({ type: 'redirect', to: '/' });
    expect(decide({ apiMode: false, kind: 'recovery' })).toEqual({ type: 'redirect', to: '/' });
  });

  it('espera a sessão carregar antes de decidir', () => {
    for (const kind of ['app', 'guest', 'recovery'] as const) {
      expect(decide({ status: 'loading', kind })).toEqual({ type: 'wait' });
    }
  });

  it('app sem sessão vai para /entrar guardando a origem; com sessão passa', () => {
    expect(decide({})).toEqual({ type: 'redirect', to: '/entrar?voltar=%2Fcartoes%3Fmes%3D2026-12' });
    expect(decide({ status: 'signed-in' })).toEqual({ type: 'allow' });
  });

  it('saída voluntária não guarda a origem', () => {
    expect(decide({ leftOnPurpose: true })).toEqual({ type: 'redirect', to: '/entrar' });
  });

  it('logado em /entrar volta para onde estava (se for caminho interno) ou para a home', () => {
    expect(decide({ kind: 'guest', status: 'signed-in', voltar: '/metas' })).toEqual({
      type: 'redirect',
      to: '/metas',
    });
    expect(decide({ kind: 'guest', status: 'signed-in', voltar: '//evil.com' })).toEqual({ type: 'redirect', to: '/' });
    expect(decide({ kind: 'guest', status: 'signed-in' })).toEqual({ type: 'redirect', to: '/' });
    expect(decide({ kind: 'guest', status: 'signed-out' })).toEqual({ type: 'allow' });
  });

  it('redefinir senha nunca expulsa (a sessão de recuperação é uma sessão)', () => {
    expect(decide({ kind: 'recovery', status: 'signed-in' })).toEqual({ type: 'allow' });
    expect(decide({ kind: 'recovery', status: 'signed-out' })).toEqual({ type: 'allow' });
  });
});

describe('shouldClearCache', () => {
  it('limpa ao sair ou trocar de pessoa; não limpa na primeira leitura nem com o mesmo usuário', () => {
    expect(shouldClearCache(undefined, 'a')).toBe(false);
    expect(shouldClearCache(undefined, null)).toBe(false);
    expect(shouldClearCache('a', 'a')).toBe(false);
    expect(shouldClearCache('a', null)).toBe(true);
    expect(shouldClearCache('a', 'b')).toBe(true);
    expect(shouldClearCache(null, 'a')).toBe(true);
  });
});

describe('schemas dos formulários', () => {
  const firstMessage = (r: { success: boolean; error?: { issues: { message: string }[] } }) =>
    r.error?.issues[0]?.message;

  it('login: e-mail válido (normalizado) e senha preenchida', () => {
    const ok = loginSchema.safeParse({ email: '  Ana@Exemplo.com ', password: 'x' });
    expect(ok.success && ok.data.email).toBe('ana@exemplo.com');
    expect(firstMessage(loginSchema.safeParse({ email: '', password: 'x' }))).toBe('Informe seu e-mail.');
    expect(firstMessage(loginSchema.safeParse({ email: 'ana@', password: 'x' }))).toMatch(/não parece certo/);
    expect(firstMessage(loginSchema.safeParse({ email: 'a@b.com', password: '' }))).toBe('Informe sua senha.');
    expect(forgotPasswordSchema.safeParse({ email: 'a@b.com' }).success).toBe(true);
  });

  it('cadastro: senha com 8+ caracteres e confirmação igual', () => {
    const valid = { email: 'a@b.com', password: '12345678', confirm: '12345678' };
    expect(signUpSchema.safeParse(valid).success).toBe(true);
    expect(firstMessage(signUpSchema.safeParse({ ...valid, password: '1234567', confirm: '1234567' }))).toBe(
      'A senha precisa ter pelo menos 8 caracteres.',
    );
    const mismatch = signUpSchema.safeParse({ ...valid, confirm: '87654321' });
    expect(mismatch.success).toBe(false);
    expect(!mismatch.success && mismatch.error.issues[0]?.path).toEqual(['confirm']);
    expect(firstMessage(mismatch)).toBe('As senhas não são iguais.');
  });

  it('redefinir senha: mesmas regras de senha', () => {
    expect(resetPasswordSchema.safeParse({ password: '12345678', confirm: '12345678' }).success).toBe(true);
    expect(resetPasswordSchema.safeParse({ password: 'curta', confirm: 'curta' }).success).toBe(false);
    expect(resetPasswordSchema.safeParse({ password: 'a'.repeat(73), confirm: 'a'.repeat(73) }).success).toBe(false);
  });
});

describe('excluir conta e erros', () => {
  it('só confirma com a palavra exata (sem diferenciar maiúsculas e espaços nas pontas)', () => {
    expect(isDeleteConfirmed(' excluir ')).toBe(true);
    expect(isDeleteConfirmed('EXCLUI')).toBe(false);
    expect(isDeleteConfirmed('')).toBe(false);
  });

  it('traduz os códigos do Supabase Auth e nunca devolve texto técnico', () => {
    expect(authErrorMessage({ code: 'invalid_credentials' })).toBe('E-mail ou senha incorretos.');
    expect(authErrorMessage({ code: 'over_email_send_rate_limit' })).toMatch(/Muitas tentativas/);
    expect(authErrorMessage({ status: 0 })).toMatch(/Sem conexão/);
    expect(authErrorMessage({ name: 'AuthRetryableFetchError' })).toMatch(/Sem conexão/);
    expect(authErrorMessage({ code: 'coisa_nova' })).toBe('Não deu certo agora. Tente de novo em instantes.');
  });
});
