import { Check, Sparkles } from 'lucide-react';

import { FOX_POSES } from '@/components/mascot/fox-poses';
import { Badge, Button, cn, toast } from '@/components/ui';
import { SectionCard } from '@/features/dashboard/bits';
import { messageOf } from '@/features/customize/customize-view';
import { useFoxMessages, useMarkFoxMessageRead } from '@/services/queries';

/**
 * Dicas que o servidor gerou por IA (automação "Dicas do Fox", ligada nas Configurações), junto das dicas fixas.
 * Não há IA no navegador: aqui só se lê o que está em `fox_messages`. Sem dicas (ou no modo demonstração), a seção some.
 */
export function FoxAiTips() {
  const messages = useFoxMessages();
  const markRead = useMarkFoxMessageRead();

  // Erro ou vazio: some. As dicas fixas logo abaixo continuam valendo.
  if (messages.isPending || messages.isError || messages.data.length === 0) return null;

  return (
    <SectionCard
      title="Dicas do Fox desta semana"
      description="Geradas por IA a partir dos totais das suas categorias. São ideias gerais, não conselho financeiro."
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
        <img src={FOX_POSES.thinking} alt="" className="w-16 shrink-0 self-center sm:w-24" />
        <ul className="grid min-w-0 flex-1 gap-3">
          {messages.data.map((m) => (
            <li key={m.id} className={cn('rounded-input border-border bg-canvas border p-4', m.readAt && 'opacity-70')}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <h3 className="text-primary font-display text-sm leading-snug font-semibold">{m.title}</h3>
                {m.readAt ? (
                  <Badge>
                    <Check aria-hidden className="size-3" /> Lida
                  </Badge>
                ) : (
                  <Badge tone="brand">
                    <Sparkles aria-hidden className="size-3" /> Nova
                  </Badge>
                )}
              </div>
              <p className="text-muted mt-1.5 text-sm leading-relaxed">{m.body}</p>
              {m.readAt ? null : (
                <Button
                  size="sm"
                  variant="ghost"
                  className="mt-2"
                  needsConnection
                  loading={markRead.isPending && markRead.variables === m.id}
                  onClick={() => {
                    markRead.mutate(m.id, {
                      onError: (e) => {
                        toast({ tone: 'danger', title: 'Não deu certo', description: messageOf(e) });
                      },
                    });
                  }}
                >
                  Marcar como lida
                </Button>
              )}
            </li>
          ))}
        </ul>
      </div>
    </SectionCard>
  );
}
