import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useSearchParams } from 'react-router';

import { Button, FormField, Input } from '@/components/ui';
import { ErrorBox } from '@/features/customize/ErrorBox';
import { getSupabase } from '@/services/api/client';

import { authErrorMessage, forgotPasswordSchema, type ForgotPasswordValues } from './auth-logic';
import { authLinkClass, AuthShell } from './AuthShell';

/** /esqueci-senha: manda o link que abre /redefinir-senha. A resposta é a mesma exista a conta ou não. */
export function ForgotPasswordPage() {
  const [params] = useSearchParams();
  const search = params.size > 0 ? `?${params.toString()}` : '';
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ForgotPasswordValues>({ resolver: zodResolver(forgotPasswordSchema), defaultValues: { email: '' } });

  async function onSubmit({ email }: ForgotPasswordValues) {
    setFormError(null);
    const { error } = await getSupabase().auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/redefinir-senha`,
    });
    if (error) setFormError(authErrorMessage(error));
    else setSentTo(email);
  }

  const back = (
    <Link to={`/entrar${search}`} className={authLinkClass}>
      Voltar para entrar
    </Link>
  );

  if (sentTo) {
    return (
      <AuthShell
        pose="searching"
        title="Confira seu e-mail"
        description={
          <>
            Se <strong className="text-primary font-semibold">{sentTo}</strong> tem conta aqui, o link para criar uma
            nova senha já está a caminho. Se não chegar, olhe também o spam.
          </>
        }
        footer={back}
      >
        <div aria-live="polite" className="sr-only">
          Pedido enviado para {sentTo}
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      pose="thinking"
      title="Esqueceu a senha?"
      description="Sem problema. Diga seu e-mail e enviamos um link para criar uma nova."
      footer={back}
    >
      <form noValidate onSubmit={(event) => void handleSubmit(onSubmit)(event)} className="grid gap-4">
        <FormField label="E-mail" error={errors.email?.message}>
          <Input type="email" inputMode="email" autoComplete="email" autoFocus {...register('email')} />
        </FormField>
        <ErrorBox message={formError} />
        <Button type="submit" block loading={isSubmitting}>
          Enviar link
        </Button>
      </form>
    </AuthShell>
  );
}
