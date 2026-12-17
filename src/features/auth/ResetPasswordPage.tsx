import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate } from 'react-router';

import { Button, FormField, Input, toast } from '@/components/ui';
import { ErrorBox } from '@/features/customize/ErrorBox';
import { getSupabase } from '@/services/api/client';

import { useAuth } from './auth-context';
import { authErrorMessage, MIN_PASSWORD_LENGTH, resetPasswordSchema, type ResetPasswordValues } from './auth-logic';
import { authLinkClass, AuthShell } from './AuthShell';

/**
 * /redefinir-senha: o link do e-mail abre esta tela já com uma sessão de recuperação (evento PASSWORD_RECOVERY,
 * tratado no AuthProvider). Sem essa sessão, o link é inválido ou venceu.
 */
export function ResetPasswordPage() {
  const { recovery, status } = useAuth();
  const navigate = useNavigate();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ResetPasswordValues>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: { password: '', confirm: '' },
  });

  async function onSubmit({ password }: ResetPasswordValues) {
    setFormError(null);
    const { error } = await getSupabase().auth.updateUser({ password });
    if (error) {
      setFormError(authErrorMessage(error));
      return;
    }
    toast({ tone: 'success', title: 'Senha atualizada', description: 'Pronto, você já está dentro.' });
    void navigate('/', { replace: true });
  }

  if (!recovery && status !== 'signed-in') {
    return (
      <AuthShell
        pose="worried"
        title="Link inválido ou vencido"
        description="Esse link de redefinição não funciona mais. Peça um novo e use-o logo que chegar."
      >
        <Button asChild block>
          <Link to="/esqueci-senha">Pedir novo link</Link>
        </Button>
        <p className="text-muted mt-4 text-center text-sm">
          <Link to="/entrar" className={authLinkClass}>
            Voltar para entrar
          </Link>
        </p>
      </AuthShell>
    );
  }

  return (
    <AuthShell pose="pointing" title="Nova senha" description="Escolha uma senha nova para a sua conta.">
      <form noValidate onSubmit={(event) => void handleSubmit(onSubmit)(event)} className="grid gap-4">
        <FormField
          label="Nova senha"
          required
          description={`Pelo menos ${String(MIN_PASSWORD_LENGTH)} caracteres.`}
          error={errors.password?.message}
        >
          <Input type="password" autoComplete="new-password" autoFocus {...register('password')} />
        </FormField>
        <FormField label="Repita a nova senha" required error={errors.confirm?.message}>
          <Input type="password" autoComplete="new-password" {...register('confirm')} />
        </FormField>
        <ErrorBox message={formError} />
        <Button type="submit" block loading={isSubmitting}>
          Salvar nova senha
        </Button>
      </form>
    </AuthShell>
  );
}
