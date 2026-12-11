import { useState } from 'react';
import { Controller, useForm, useWatch, type FieldErrors, type Resolver } from 'react-hook-form';

import { CARD_BRANDS, CARD_TEXTURES, CARD_THEMES, CreditCard3D } from '@/components/card3d';
import {
  Button,
  cn,
  Dialog,
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  FormField,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  toast,
} from '@/components/ui';
import { ValidationError } from '@/services/errors';
import { useCreateCard, useUpdateCard } from '@/services/queries';
import type { Card, CardBrand, CardTexture, CardTheme } from '@/types/entities';

import { cardToFormValues, EMPTY_CARD_FORM, previewFromForm, validateCardForm, type CardFormValues } from './card-form';
import { ResponsiveDialogContent } from './ResponsiveDialogContent';

interface CardFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Com cartão: edição. Sem: cadastro. */
  card?: Card | undefined;
  onSaved?: (card: Card) => void;
}

/** Cadastro e edição de cartão (§4.2): o cartão 3D se monta ao vivo enquanto o formulário é preenchido. */
export function CardFormDialog({ open, onOpenChange, card, onSaved }: CardFormDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <ResponsiveDialogContent size="lg">
        <DialogHeader>
          <DialogTitle>{card ? `Editar ${card.nickname}` : 'Novo cartão'}</DialogTitle>
          <DialogDescription>
            Só precisamos dos 4 últimos dígitos. Número completo, código de segurança e validade nunca são pedidos.
          </DialogDescription>
        </DialogHeader>
        <CardForm
          card={card}
          onSaved={(saved) => {
            onOpenChange(false);
            onSaved?.(saved);
          }}
        />
      </ResponsiveDialogContent>
    </Dialog>
  );
}

const resolver: Resolver<CardFormValues> = (values) => {
  const result = validateCardForm(values);
  if (result.ok) return { values, errors: {} };
  const errors = Object.fromEntries(
    Object.entries(result.errors).map(([key, message]) => [key, { type: 'validation', message }]),
  ) as FieldErrors<CardFormValues>;
  return { values: {}, errors };
};

const brandEntries = Object.entries(CARD_BRANDS) as [CardBrand, string][];
const themeEntries = Object.entries(CARD_THEMES) as [CardTheme, (typeof CARD_THEMES)[CardTheme]][];
const textureEntries = Object.entries(CARD_TEXTURES) as [CardTexture, (typeof CARD_TEXTURES)[CardTexture]][];

function CardForm({ card, onSaved }: { card: Card | undefined; onSaved: (card: Card) => void }) {
  const create = useCreateCard();
  const update = useUpdateCard();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<CardFormValues>({ defaultValues: card ? cardToFormValues(card) : EMPTY_CARD_FORM, resolver });
  const values = { ...EMPTY_CARD_FORM, ...useWatch({ control }) };
  const pending = create.isPending || update.isPending;

  async function onSubmit(form: CardFormValues) {
    const result = validateCardForm(form);
    if (!result.ok) return;
    setFormError(null);
    try {
      const saved = card
        ? await update.mutateAsync({ id: card.id, patch: result.input })
        : await create.mutateAsync(result.input);
      toast({ tone: 'success', title: card ? 'Cartão atualizado' : 'Cartão cadastrado!', description: saved.nickname });
      onSaved(saved);
    } catch (error) {
      if (error instanceof ValidationError) {
        for (const issue of error.issues) {
          if (issue.path in EMPTY_CARD_FORM) setError(issue.path as keyof CardFormValues, { message: issue.message });
          else setFormError(issue.message);
        }
      } else {
        setFormError(error instanceof Error ? error.message : 'Não deu para salvar agora. Tente de novo.');
      }
    }
  }

  return (
    <form
      noValidate
      onSubmit={(event) => void handleSubmit(onSubmit)(event)}
      className="grid gap-x-6 gap-y-5 sm:grid-cols-[minmax(0,15rem)_minmax(0,1fr)]"
    >
      <div className="sm:sticky sm:top-0 sm:self-start">
        <div className="mx-auto max-w-72">
          <CreditCard3D card={previewFromForm(values)} />
        </div>
        <p className="text-muted mt-3 text-center text-xs">Toque no cartão para ver o verso.</p>
      </div>

      <div className="grid gap-4">
        <FormField label="Apelido" required error={errors.nickname?.message}>
          <Input autoComplete="off" placeholder="Ex.: Cartão do dia a dia" {...register('nickname')} />
        </FormField>
        <FormField label="Banco" required error={errors.bank?.message}>
          <Input autoComplete="off" placeholder="Ex.: Banco Aurora" {...register('bank')} />
        </FormField>
        <div className="grid grid-cols-2 gap-3">
          <FormField label="Bandeira" required error={errors.brand?.message}>
            <Controller
              control={control}
              name="brand"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger onBlur={field.onBlur}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {brandEntries.map(([value, label]) => (
                      <SelectItem key={value} value={value}>
                        {value === 'other' ? 'Outra' : label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
          </FormField>
          <FormField label="4 últimos dígitos" required error={errors.last4?.message}>
            <Input
              inputMode="numeric"
              autoComplete="off"
              maxLength={4}
              placeholder="0000"
              className="tabular"
              {...register('last4')}
            />
          </FormField>
        </div>
        <FormField label="Limite" required error={errors.limit?.message}>
          <Input
            inputMode="decimal"
            autoComplete="off"
            leading="R$"
            placeholder="5.000,00"
            className="tabular"
            {...register('limit')}
          />
        </FormField>
        <div className="grid grid-cols-2 gap-3">
          <FormField label="Dia do fechamento" required error={errors.closingDay?.message}>
            <Input inputMode="numeric" autoComplete="off" maxLength={2} placeholder="25" {...register('closingDay')} />
          </FormField>
          <FormField label="Dia do vencimento" required error={errors.dueDay?.message}>
            <Input inputMode="numeric" autoComplete="off" maxLength={2} placeholder="5" {...register('dueDay')} />
          </FormField>
        </div>
        {card ? (
          <p className="text-muted -mt-1 text-xs leading-relaxed">
            Mudou o fechamento ou o vencimento? A mudança vale a partir da próxima fatura; as já fechadas continuam como
            estão.
          </p>
        ) : null}

        <fieldset>
          <legend className="text-sm font-medium">Cor de destaque</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {themeEntries.map(([value, theme]) => (
              <label key={value} title={theme.label} className="relative cursor-pointer">
                <input type="radio" value={value} className="peer sr-only" {...register('theme')} />
                <span
                  aria-hidden
                  className={cn(
                    'border-border-control block size-9 rounded-full border-2 transition-[scale,box-shadow] duration-150',
                    'peer-checked:ring-brand-500 peer-checked:ring-offset-elevated peer-checked:ring-2 peer-checked:ring-offset-2',
                    'peer-focus-visible:ring-brand-500/60 peer-focus-visible:ring-3 hover:scale-105 reduce-motion:hover:scale-100',
                  )}
                  style={{ background: theme.color }}
                />
                <span className="sr-only">{theme.label}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset>
          <legend className="text-sm font-medium">Textura</legend>
          <div className="mt-2 grid grid-cols-3 gap-2">
            {textureEntries.map(([value, art]) => (
              <label key={value} className="cursor-pointer">
                <input type="radio" value={value} className="peer sr-only" {...register('texture')} />
                <span
                  aria-hidden
                  className={cn(
                    'border-border-control relative block aspect-[1.586] overflow-hidden rounded-[8px] border',
                    'peer-checked:ring-brand-500 peer-checked:ring-offset-elevated peer-checked:ring-2 peer-checked:ring-offset-2',
                    'peer-focus-visible:ring-brand-500/60 peer-focus-visible:ring-3',
                  )}
                  style={{ background: art.background }}
                >
                  {art.image ? <img src={art.image} alt="" className="size-full object-cover" /> : null}
                </span>
                <span className="text-muted peer-checked:text-primary mt-1 block truncate text-xs">{art.label}</span>
              </label>
            ))}
          </div>
        </fieldset>

        {formError ? (
          <p role="alert" className="text-danger-text bg-danger/12 rounded-input px-3 py-2 text-sm">
            {formError}
          </p>
        ) : null}
      </div>

      <DialogFooter className="sm:col-span-2 sm:mt-1">
        <DialogClose asChild>
          <Button variant="ghost">Cancelar</Button>
        </DialogClose>
        <Button type="submit" loading={pending}>
          {card ? 'Salvar alterações' : 'Cadastrar cartão'}
        </Button>
      </DialogFooter>
    </form>
  );
}
