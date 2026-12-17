import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useSearchParams } from 'react-router';

import { Button, FormField, Input } from '@/components/ui';
import { ErrorBox } from '@/features/customize/ErrorBox';
import { getSupabase } from '@/services/api/client';

import { authErrorMessage, MIN_PASSWORD_LENGTH, signUpSchema, type SignUpValues } from './auth-logic';
import { authLinkClass, AuthShell } from './AuthShell';

/** /cadastro: cria a conta e pede a confirmação por e-mail (o Supabase só devolve sessão se a confirmação estiver desligada). */
export function SignUpPage() {
  const [params] = useSearchParams();
  const search = params.size > 0 ? `?${params.toString()}` : '';
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<SignUpValues>({
    resolver: zodResolver(signUpSchema),
    defaultValues: { email: '', password: '', confirm: '' },
  });

  async function onSubmit({ email, password }: SignUpValues) {
    setFormError(null);
    const { data, error } = await getSupabase().auth.signUp({
      email,
      password,
      options: { emailRedirectTo: `${window.location.origin}/` },
    });
    if (error) setFormError(authErrorMessage(error));
    // Com sessão (confirmação desligada) o guard já leva para o app; sem sessão, falta confirmar o e-mail.
    else if (!data.session) setSentTo(email);
  }

  if (sentTo) {
    return (
      <AuthShell
        pose="searching"
        title="Confira seu e-mail"
        description={
          <>
            Enviamos um link de confirmação para <strong className="text-primary font-semibold">{sentTo}</strong>. Toque
            nele para ativar a conta e já entrar. Se não chegar, olhe também o spam.
          </>
        }
        footer={
          <Link to={`/entrar${search}`} className={authLinkClass}>
            Voltar para entrar
          </Link>
        }
      >
        <div aria-live="polite" className="sr-only">
          Conta criada. Confirmação enviada para {sentTo}.
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      pose="happy"
      title="Crie sua conta"
      description="Leva um minutinho. Seus dados ficam guardados na sua conta, em qualquer aparelho."
      footer={
        <>
          Já tem conta?{' '}
          <Link to={`/entrar${search}`} className={authLinkClass}>
            Entrar
          </Link>
        </>
      }
    >
      <form noValidate onSubmit={(event) => void handleSubmit(onSubmit)(event)} className="grid gap-4">
        <FormField label="E-mail" required error={errors.email?.message}>
          <Input type="email" inputMode="email" autoComplete="email" autoFocus {...register('email')} />
        </FormField>
        <FormField
          label="Senha"
          required
          description={`Pelo menos ${String(MIN_PASSWORD_LENGTH)} caracteres.`}
          error={errors.password?.message}
        >
          <Input type="password" autoComplete="new-password" {...register('password')} />
        </FormField>
        <FormField label="Repita a senha" required error={errors.confirm?.message}>
          <Input type="password" autoComplete="new-password" {...register('confirm')} />
        </FormField>
        <ErrorBox message={formError} />
        <Button type="submit" block loading={isSubmitting}>
          Criar conta
        </Button>
      </form>
    </AuthShell>
  );
}
