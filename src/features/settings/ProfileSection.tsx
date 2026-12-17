import { Info } from 'lucide-react';
import { useState } from 'react';
import { Controller, useForm, type FieldErrors, type Resolver } from 'react-hook-form';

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
  toast,
} from '@/components/ui';
import { LoadError } from '@/features/cards/card-bits';
import { ErrorBox } from '@/features/customize/ErrorBox';
import { messageOf } from '@/features/customize/customize-view';
import { useSettings, useUpdateSettings } from '@/services/queries';
import type { Settings } from '@/types/entities';

import {
  MONTH_START_DAYS,
  profileToFormValues,
  TIME_ZONE_LABELS,
  validateProfileForm,
  type ProfileFormValues,
} from './settings-view';

const resolver: Resolver<ProfileFormValues> = (values) => {
  const result = validateProfileForm(values);
  if (result.ok) return { values, errors: {} };
  const errors = Object.fromEntries(
    Object.entries(result.errors).map(([key, message]) => [key, { type: 'validation', message }]),
  ) as FieldErrors<ProfileFormValues>;
  return { values: {}, errors };
};

/** Perfil (nome), moeda (fixa em BRL), dia de início do mês financeiro e fuso horário. */
export function ProfileSection() {
  const settings = useSettings();
  if (settings.isPending) {
    return (
      <div className="grid gap-4" aria-busy aria-label="Carregando perfil">
        <Skeleton className="h-16" />
        <Skeleton className="h-16" />
      </div>
    );
  }
  if (settings.isError) return <LoadError what="seu perfil" onRetry={() => void settings.refetch()} />;
  // Remonta só quando o valor salvo muda de verdade (ex.: restaurar dados), não a cada refetch.
  const { displayName, monthStartDay, timezone } = settings.data;
  return <ProfileForm key={`${displayName}|${monthStartDay}|${timezone}`} settings={settings.data} />;
}

function ProfileForm({ settings }: { settings: Settings }) {
  const update = useUpdateSettings();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    control,
    handleSubmit,
    reset,
    formState: { errors, isDirty },
  } = useForm<ProfileFormValues>({ defaultValues: profileToFormValues(settings), resolver });

  async function onSubmit(form: ProfileFormValues) {
    const result = validateProfileForm(form);
    if (!result.ok) return;
    setFormError(null);
    try {
      const saved = await update.mutateAsync(result.patch);
      reset(profileToFormValues(saved));
      toast({ tone: 'success', title: 'Perfil salvo', description: `Tudo certo, ${saved.displayName}!` });
    } catch (error) {
      setFormError(messageOf(error));
    }
  }

  return (
    <form noValidate onSubmit={(event) => void handleSubmit(onSubmit)(event)} className="grid gap-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Nome de exibição" required error={errors.displayName?.message}>
          <Input
            autoComplete="nickname"
            maxLength={40}
            placeholder="Como quer ser chamado"
            {...register('displayName')}
          />
        </FormField>
        <div className="flex flex-col gap-2">
          <span className="text-sm font-medium">Moeda</span>
          <div className="border-border rounded-input bg-canvas flex min-h-10 items-center justify-between gap-2 border px-3 text-sm">
            <span>Real brasileiro (R$)</span>
            <Badge>BRL</Badge>
          </div>
          <p className="text-muted text-xs">Por enquanto o app trabalha só com reais.</p>
        </div>
      </div>
      <FormField
        label="Dia de início do mês financeiro"
        description="Ex.: se o salário cai no dia 5, o seu mês pode começar no dia 5."
        error={errors.monthStartDay?.message}
      >
        <Controller
          control={control}
          name="monthStartDay"
          render={({ field }) => (
            <Select value={field.value} onValueChange={field.onChange}>
              <SelectTrigger onBlur={field.onBlur} className="sm:max-w-56">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {MONTH_START_DAYS.map((day) => (
                  <SelectItem key={day} value={String(day)}>
                    Dia {day}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        />
      </FormField>
      <p className="bg-info/12 text-info-text rounded-input flex gap-2 px-3 py-2.5 text-sm leading-relaxed">
        <Info aria-hidden className="mt-0.5 size-4 shrink-0" />
        <span>
          Com o mês começando no dia 5, “dezembro” vai de 5/12 a 4/01. O resumo do mês, a sobra prevista, o fluxo e a
          projeção seguem esse período. As faturas dos cartões continuam pelo mês de fechamento.
        </span>
      </p>
      <FormField
        label="Fuso horário"
        description="Define o que é “hoje” e o que está atrasado."
        error={errors.timezone?.message}
      >
        <Controller
          control={control}
          name="timezone"
          render={({ field }) => (
            <Select value={field.value} onValueChange={field.onChange}>
              <SelectTrigger onBlur={field.onBlur} className="sm:max-w-80">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(TIME_ZONE_LABELS).map(([id, label]) => (
                  <SelectItem key={id} value={id}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        />
      </FormField>
      <ErrorBox message={formError} />
      <div className="flex justify-end">
        <Button type="submit" loading={update.isPending} disabled={!isDirty}>
          Salvar perfil
        </Button>
      </div>
    </form>
  );
}
