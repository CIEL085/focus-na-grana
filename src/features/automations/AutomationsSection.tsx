import { Info } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Controller, useForm, useWatch, type FieldErrors, type Resolver } from 'react-hook-form';

import {
  Badge,
  Button,
  FormField,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
  Switch,
  toast,
} from '@/components/ui';
import { LoadError } from '@/features/cards/card-bits';
import { ErrorBox } from '@/features/customize/ErrorBox';
import { messageOf } from '@/features/customize/customize-view';
import { isApiMode } from '@/services/config';
import { useNotificationSettings, useUpdateNotificationSettings } from '@/services/queries';
import type { NotificationSettings } from '@/types/automations';

import {
  alertsWithoutChannel,
  HOUR_OPTIONS,
  LEAD_DAY_OPTIONS,
  settingsToFormValues,
  validateAutomationsForm,
  type AutomationsFormValues,
} from './automations-view';

const resolver: Resolver<AutomationsFormValues> = (values) => {
  const result = validateAutomationsForm(values);
  if (result.ok) return { values, errors: {} };
  const errors = Object.fromEntries(
    Object.entries(result.errors).map(([key, message]) => [key, { type: 'validation', message }]),
  ) as FieldErrors<AutomationsFormValues>;
  return { values: {}, errors };
};

/** Configurações → Alertas e automações: o que o servidor (N8N) pode fazer por você. Tudo começa desligado. */
export function AutomationsSection() {
  const settings = useNotificationSettings();
  if (settings.isPending) {
    return (
      <div className="grid gap-4" aria-busy aria-label="Carregando automações">
        <Skeleton className="h-16" />
        <Skeleton className="h-16" />
        <Skeleton className="h-16" />
      </div>
    );
  }
  if (settings.isError) return <LoadError what="as automações" onRetry={() => void settings.refetch()} />;
  return <AutomationsForm key={JSON.stringify(settings.data)} settings={settings.data} />;
}

function AutomationsForm({ settings }: { settings: NotificationSettings }) {
  const update = useUpdateNotificationSettings();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    control,
    handleSubmit,
    reset,
    formState: { errors, isDirty },
  } = useForm<AutomationsFormValues>({ defaultValues: settingsToFormValues(settings), resolver });
  const values = useWatch({ control }) as AutomationsFormValues;

  async function onSubmit(form: AutomationsFormValues) {
    const result = validateAutomationsForm(form);
    if (!result.ok) return;
    setFormError(null);
    try {
      const saved = await update.mutateAsync(result.patch);
      reset(settingsToFormValues(saved));
      toast({
        tone: 'success',
        title: 'Automações salvas',
        description: 'As mudanças valem a partir da próxima rodada.',
      });
    } catch (error) {
      setFormError(messageOf(error));
    }
  }

  return (
    <form noValidate onSubmit={(event) => void handleSubmit(onSubmit)(event)} className="grid gap-6">
      <p className="bg-info/12 text-info-text rounded-input flex gap-2 px-3 py-2.5 text-sm leading-relaxed">
        <Info aria-hidden className="mt-0.5 size-4 shrink-0" />
        <span>
          {isApiMode
            ? 'Estas automações rodam em um servidor (N8N), não no seu navegador, e só mexem no que você ligar aqui. O app funciona normalmente sem elas.'
            : 'No modo demonstração nenhuma automação roda: estas escolhas ficam só neste navegador. Com uma conta, o servidor passa a cumpri-las. O app funciona normalmente sem elas.'}
        </span>
      </p>

      <fieldset className="grid gap-4">
        <legend className="mb-1 text-sm font-semibold">Canais de aviso</legend>
        <SwitchRow
          name="emailEnabled"
          control={control}
          title="E-mail"
          description="Vai para o e-mail com que você entra no app."
        />
        <SwitchRow
          name="telegramEnabled"
          control={control}
          title="Telegram"
          description="Mensagem no seu Telegram, com o bot do seu servidor."
        />
        {values.telegramEnabled || values.telegramChatId !== '' ? (
          <div className="grid gap-3 sm:pl-2">
            <FormField
              label="Número do chat (chat id)"
              required={values.telegramEnabled}
              error={errors.telegramChatId?.message}
              description="Só números. Grupos começam com “-”."
            >
              <Input
                inputMode="numeric"
                autoComplete="off"
                spellCheck={false}
                className="sm:max-w-64"
                {...register('telegramChatId')}
              />
            </FormField>
            <details className="text-muted text-xs leading-relaxed">
              <summary className="text-primary cursor-pointer text-sm font-medium">
                Como descobrir o meu número?
              </summary>
              <ol className="mt-2 list-decimal space-y-1 pl-5">
                <li>No Telegram, abra uma conversa com o bot do seu servidor e mande “oi”.</li>
                <li>
                  Mande qualquer mensagem para o bot <span className="font-mono">@userinfobot</span>: ele responde com o
                  seu número (“Id”).
                </li>
                <li>
                  Cole o número aqui. Para um grupo, adicione o bot ao grupo e use o número do grupo (começa com “-”).
                </li>
              </ol>
            </details>
          </div>
        ) : null}
      </fieldset>

      <div className="border-border border-t" />

      <fieldset className="grid gap-4">
        <legend className="mb-1 text-sm font-semibold">Alertas de vencimento</legend>
        <SwitchRow
          name="alertsEnabled"
          control={control}
          title="Avisar das contas e faturas que vencem"
          description="Um resumo por dia, enquanto houver algo vencendo ou atrasado (até 30 dias de atraso)."
        />
        {alertsWithoutChannel(values) ? (
          <p role="status" className="text-warning-text text-sm">
            Escolha ao menos um canal acima, senão nada será enviado.
          </p>
        ) : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="Avisar com antecedência de" error={errors.leadDays?.message}>
            <Controller
              control={control}
              name="leadDays"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange} disabled={!values.alertsEnabled}>
                  <SelectTrigger onBlur={field.onBlur}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {LEAD_DAY_OPTIONS.map((o) => (
                      <SelectItem key={o.value} value={o.value}>
                        {o.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
          </FormField>
          <FormField
            label="Horário do aviso"
            description="Hora local, no fuso do seu perfil. Se o servidor atrasar, o aviso sai em até 3 horas."
            error={errors.alertHour?.message}
          >
            <Controller
              control={control}
              name="alertHour"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange} disabled={!values.alertsEnabled}>
                  <SelectTrigger onBlur={field.onBlur}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {HOUR_OPTIONS.map((o) => (
                      <SelectItem key={o.value} value={o.value}>
                        {o.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
          </FormField>
        </div>
      </fieldset>

      <div className="border-border border-t" />

      <fieldset className="grid gap-4">
        <legend className="mb-1 text-sm font-semibold">Outras automações</legend>
        <SwitchRow
          name="aiTipsEnabled"
          control={control}
          title="Dicas do Fox por IA"
          badge="Usa IA"
          description="Uma vez por semana o servidor manda a um modelo de linguagem só os totais por categoria dos últimos 30 dias (nunca descrições, contas, cartões nem o seu nome) e traz de 3 a 5 dicas. Elas aparecem em Dicas e nas falas do Fox."
        />
        <SwitchRow
          name="yieldEnabled"
          control={control}
          title="Rentabilidade dos investimentos"
          badge="Altera valores"
          description="Em dias úteis, atualiza o valor atual dos investimentos com indexador (CDI ou Selic) usando a taxa do Banco Central. É uma estimativa do rendimento bruto, sem impostos."
        />
      </fieldset>

      <ErrorBox message={formError} />
      <div className="flex justify-end">
        <Button type="submit" loading={update.isPending} disabled={!isDirty}>
          Salvar automações
        </Button>
      </div>
    </form>
  );
}

function SwitchRow({
  name,
  control,
  title,
  description,
  badge,
}: {
  name: 'emailEnabled' | 'telegramEnabled' | 'alertsEnabled' | 'aiTipsEnabled' | 'yieldEnabled';
  control: ReturnType<typeof useForm<AutomationsFormValues>>['control'];
  title: string;
  description: ReactNode;
  badge?: string;
}) {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field }) => (
        <label className="flex items-start gap-4">
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-2 font-medium">
              {title}
              {badge ? <Badge tone="warning">{badge}</Badge> : null}
            </span>
            <span className="text-muted mt-0.5 block text-sm leading-relaxed">{description}</span>
          </span>
          <Switch checked={field.value} onCheckedChange={field.onChange} onBlur={field.onBlur} className="mt-0.5" />
        </label>
      )}
    />
  );
}
