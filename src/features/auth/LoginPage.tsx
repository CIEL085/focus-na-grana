import { zodResolver } from '@hookform/resolvers/zod';
import { Mail } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useSearchParams } from 'react-router';

import { Button, FormField, Input, SegmentedControl } from '@/components/ui';
import { ErrorBox } from '@/features/customize/ErrorBox';
import { getSupabase } from '@/services/api/client';

import {
  authErrorMessage,
  loginSchema,
  magicLinkSchema,
  safeRedirectPath,
  type LoginValues,
  type MagicLinkValues,
} from './auth-logic';
import { authLinkClass, AuthShell } from './AuthShell';

type Mode = 'senha' | 'link';

const MODES = [
  { value: 'senha', label: 'E-mail e senha' },
  { value: 'link', label: 'Link por e-mail' },
] as const satisfies readonly { value: Mode; label: string }[];

/** /entrar: e-mail + senha ou link mágico. Depois de entrar, o guard leva para `?voltar=` (ou para a home). */
export function LoginPage() {
  const [params] = useSearchParams();
  const search = params.size > 0 ? `?${params.toString()}` : '';
  const [mode, setMode] = useState<Mode>('senha');
  const [sentTo, setSentTo] = useState<string | null>(null);

  if (sentTo) {
    return (
      <AuthShell
        pose="searching"
        title="Confira seu e-mail"
        description={
          <>
            Enviamos um link de acesso para <strong className="text-primary font-semibold">{sentTo}</strong>. Abra a
            mensagem neste aparelho e toque no link para entrar. Se não chegar, olhe também o spam.
          </>
        }
        footer={
          <button
            type="button"
            className={authLinkClass}
            onClick={() => {
              setSentTo(null);
            }}
          >
            Usar outro e-mail
          </button>
        }
      >
        <div aria-live="polite" className="sr-only">
          Link enviado para {sentTo}
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      pose="wave"
      title="Que bom te ver!"
      description="Entre para continuar de onde parou."
      footer={
        <>
          Ainda não tem conta?{' '}
          <Link to={`/cadastro${search}`} className={authLinkClass}>
            Cadastre-se
          </Link>
        </>
      }
    >
      <div className="grid gap-5">
        <SegmentedControl label="Como entrar" options={MODES} value={mode} onValueChange={setMode} className="w-full" />
        {mode === 'senha' ? (
          <PasswordForm search={search} />
        ) : (
          <MagicLinkForm voltar={params.get('voltar')} onSent={setSentTo} />
        )}
      </div>
    </AuthShell>
  );
}

function PasswordForm({ search }: { search: string }) {
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginValues>({ resolver: zodResolver(loginSchema), defaultValues: { email: '', password: '' } });

  async function onSubmit(values: LoginValues) {
    setFormError(null);
    const { error } = await getSupabase().auth.signInWithPassword(values);
    // Sucesso: o AuthProvider recebe a sessão e o guard redireciona; nada a fazer aqui.
    if (error) setFormError(authErrorMessage(error));
  }

  return (
    <form noValidate onSubmit={(event) => void handleSubmit(onSubmit)(event)} className="grid gap-4">
      <FormField label="E-mail" error={errors.email?.message}>
        <Input type="email" inputMode="email" autoComplete="email" autoFocus {...register('email')} />
      </FormField>
      <FormField label="Senha" error={errors.password?.message}>
        <Input type="password" autoComplete="current-password" {...register('password')} />
      </FormField>
      <Link to={`/esqueci-senha${search}`} className={`${authLinkClass} -mt-1 self-end text-sm`}>
        Esqueci minha senha
      </Link>
      <ErrorBox message={formError} />
      <Button type="submit" block loading={isSubmitting}>
        Entrar
      </Button>
    </form>
  );
}

function MagicLinkForm({ voltar, onSent }: { voltar: string | null; onSent: (email: string) => void }) {
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<MagicLinkValues>({ resolver: zodResolver(magicLinkSchema), defaultValues: { email: '' } });

  async function onSubmit({ email }: MagicLinkValues) {
    setFormError(null);
    const { error } = await getSupabase().auth.signInWithOtp({
      email,
      options: { emailRedirectTo: `${window.location.origin}${safeRedirectPath(voltar)}` },
    });
    if (error) setFormError(authErrorMessage(error));
    else onSent(email);
  }

  return (
    <form noValidate onSubmit={(event) => void handleSubmit(onSubmit)(event)} className="grid gap-4">
      <FormField
        label="E-mail"
        description="Mandamos um link que entra na sua conta, sem precisar de senha."
        error={errors.email?.message}
      >
        <Input type="email" inputMode="email" autoComplete="email" autoFocus {...register('email')} />
      </FormField>
      <ErrorBox message={formError} />
      <Button type="submit" block icon={<Mail aria-hidden />} loading={isSubmitting}>
        Enviar link de acesso
      </Button>
    </form>
  );
}
