/**
 * Lógica pura do formulário de cartão: o formulário guarda texto (limite em reais, dias digitados) e aqui
 * isso vira `CardInput` validado pelo `cardInputSchema` (mesmas mensagens do serviço).
 */
import type { CreditCard3DData } from '@/components/card3d';
import { formatBRL, parseBRL } from '@/lib/money';
import type { Card, CardBrand, CardTexture, CardTheme } from '@/types/entities';
import { cardInputSchema, type CardInput } from '@/types/schemas';

export interface CardFormValues {
  nickname: string;
  bank: string;
  brand: CardBrand;
  last4: string;
  /** Limite em reais, como digitado ("5.000,00"). */
  limit: string;
  closingDay: string;
  dueDay: string;
  theme: CardTheme;
  texture: CardTexture;
}

export type CardFormErrors = Partial<Record<keyof CardFormValues, string>>;

export type CardFormResult = { ok: true; input: CardInput } | { ok: false; errors: CardFormErrors };

export const EMPTY_CARD_FORM: CardFormValues = {
  nickname: '',
  bank: '',
  brand: 'mastercard',
  last4: '',
  limit: '',
  closingDay: '',
  dueDay: '',
  theme: 'orange',
  texture: 'focus-orange',
};

/** "R$ 5.000,00" sem o "R$" (o campo já mostra o prefixo). */
const reaisText = (cents: number) => formatBRL(cents).replace('R$', '').trim();

export function cardToFormValues(card: Card): CardFormValues {
  return {
    nickname: card.nickname,
    bank: card.bank,
    brand: card.brand,
    last4: card.last4,
    limit: reaisText(card.limit),
    closingDay: String(card.closingDay),
    dueDay: String(card.dueDay),
    theme: card.theme,
    texture: card.texture,
  };
}

/** Dia digitado → número; texto que não é dia vira 0 para cair na mensagem "Dia entre 1 e 31." do schema. */
const toDay = (text: string) => (/^\d{1,2}$/.test(text.trim()) ? Number(text.trim()) : 0);

export function validateCardForm(values: CardFormValues): CardFormResult {
  const limit = parseBRL(values.limit);
  const parsed = cardInputSchema.safeParse({
    ...values,
    last4: values.last4.trim(),
    // Limite ilegível ganha mensagem própria abaixo; aqui vai um valor válido para não duplicar o erro
    limit: limit ?? 1,
    closingDay: toDay(values.closingDay),
    dueDay: toDay(values.dueDay),
  });

  const errors: CardFormErrors = {};
  if (limit === null) errors.limit = 'Informe o limite em reais, ex.: 5.000,00.';
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const key = issue.path[0] as keyof CardFormValues | undefined;
      if (key !== undefined && errors[key] === undefined) errors[key] = issue.message;
    }
  }
  if (parsed.success && Object.keys(errors).length === 0) return { ok: true, input: parsed.data };
  return { ok: false, errors };
}

/** O cartão que se monta ao vivo enquanto o formulário é preenchido (campos vazios ganham um texto de exemplo). */
export function previewFromForm(values: CardFormValues): CreditCard3DData {
  const day = (text: string) => {
    const d = toDay(text);
    return d >= 1 && d <= 31 ? d : 0;
  };
  return {
    nickname: values.nickname.trim() || 'Meu cartão',
    bank: values.bank.trim() || 'Seu banco',
    brand: values.brand,
    last4: values.last4.replace(/\D/g, '').slice(0, 4).padEnd(4, '•'),
    limit: Math.max(0, parseBRL(values.limit) ?? 0),
    closingDay: day(values.closingDay),
    dueDay: day(values.dueDay),
    theme: values.theme,
    texture: values.texture,
  };
}
