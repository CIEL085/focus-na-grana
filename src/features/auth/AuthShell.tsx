import type { ReactNode } from 'react';
import { Link } from 'react-router';

import { AmbientGradient } from '@/app/layout/AmbientGradient';
import { FOX_POSES } from '@/components/mascot/fox-poses';
import { BrandMark, Card } from '@/components/ui';
import type { MascotState } from '@/types';

/** Link de texto das telas de autenticação. */
export const authLinkClass = 'text-brand-text rounded-sm font-medium hover:underline';

interface AuthShellProps {
  pose: MascotState;
  title: string;
  description?: ReactNode;
  children: ReactNode;
  /** Atalhos abaixo do cartão (ex.: "Não tem conta? Cadastre-se"). */
  footer?: ReactNode;
}

/** Moldura das telas /entrar, /cadastro, /esqueci-senha e /redefinir-senha: marca, Fox e cartão centralizado. */
export function AuthShell({ pose, title, description, children, footer }: AuthShellProps) {
  return (
    <div className="relative isolate min-h-dvh">
      <AmbientGradient />
      <main
        id="conteudo"
        className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-6 px-[max(1rem,env(safe-area-inset-left))] py-10"
      >
        <Link
          to="/"
          aria-label="Focus na Grana"
          className="text-brand-500 rounded-input flex items-center justify-center gap-2.5 self-center"
        >
          <BrandMark className="size-8" />
          <span className="font-display text-primary text-lg leading-none font-semibold tracking-[-0.01em]">
            Focus na Grana
          </span>
        </Link>

        <Card className="p-6 sm:p-8">
          <div className="flex flex-col items-center text-center">
            <img src={FOX_POSES[pose]} alt="" width={96} height={96} className="size-24 object-contain" />
            <h1 className="font-display mt-3 text-2xl leading-tight font-semibold text-balance">{title}</h1>
            {description ? <p className="text-muted mt-2 text-sm leading-relaxed text-pretty">{description}</p> : null}
          </div>
          <div className="mt-6">{children}</div>
        </Card>

        {footer ? <p className="text-muted text-center text-sm">{footer}</p> : null}
      </main>
    </div>
  );
}
