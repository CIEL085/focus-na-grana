/**
 * Lógica pura do formulário de lançamento: o formulário guarda texto (valor em reais, parcelas digitadas) e aqui
 * isso vira `TransactionInput` validado pelo `transactionInputSchema` (mesmas mensagens do serviço).
 */
import { addMonthsToMonth, dateInMonth, monthOf } from '@/lib/dates';
import { dueDateOf, invoiceMonthForCard } from '@/lib/invoices';
import { formatBRL, parseBRL, splitInstallments } from '@/lib/money';
import type { Card, Cents, IsoDate, PaymentMethod, Transaction, TransactionKind, YearMonth } from '@/types/entities';
import { transactionInputSchema, type TransactionInput } from '@/types/schemas';

export type Repeat = 'none' | 'monthly' | 'yearly';

export interface TransactionFormValues {
  kind: TransactionKind;
  /** Valor em reais, como digitado ("1.234,56"). */
  amount: string;
  description: string;
  categoryId: string;
  tagIds: string[];
  paymentMethod: PaymentMethod;
  /** '' = escolher depois (só quando pendente). */
  accountId: string;
  cardId: string;
  /** Quantidade de parcelas (só crédito, só no cadastro). */
  installments: string;
  date: IsoDate;
  /** Pago/recebido (fora do crédito). */
  paid: boolean;
  repeat: Repeat;
  /** '' = sem data final. */
  repeatUntil: string;
}

export type TransactionFormErrors = Partial<Record<keyof TransactionFormValues, string>>;

export type TransactionFormResult =
  | { ok: true; input: TransactionInput; repeat: Repeat; repeatUntil: IsoDate | undefined }
  | { ok: false; errors: TransactionFormErrors };

export function emptyTransactionForm(kind: TransactionKind, today: IsoDate): TransactionFormValues {
  return {
    kind,
    amount: '',
    description: '',
    categoryId: '',
    tagIds: [],
    paymentMethod: 'pix',
    accountId: '',
    cardId: '',
    installments: '1',
    date: today,
    // Gasto do dia a dia já saiu da conta; conta fixa e ganho costumam ser previstos.
    paid: kind === 'variable',
    repeat: kind === 'fixed' ? 'monthly' : 'none',
    repeatUntil: '',
  };
}

const reaisText = (cents: Cents) => formatBRL(cents).replace('R$', '').trim();

export function transactionToFormValues(tx: Transaction): TransactionFormValues {
  return {
    kind: tx.kind,
    amount: reaisText(tx.amount),
    description: tx.description,
    categoryId: tx.categoryId,
    tagIds: [...tx.tagIds],
    paymentMethod: tx.paymentMethod,
    accountId: tx.accountId ?? '',
    cardId: tx.cardId ?? '',
    installments: '1',
    date: tx.date,
    paid: tx.status === 'paid',
    repeat: tx.recurrence?.frequency ?? 'none',
    repeatUntil: tx.recurrence?.endDate ?? '',
  };
}

const toInstallments = (text: string) => (/^\d{1,2}$/.test(text.trim()) ? Number(text.trim()) : 0);

/**
 * Formulário → entrada do serviço. Em `edit` não há parcelamento nem repetição (valem só no cadastro):
 * a edição mexe em um lançamento só (descrição, categoria e tags o serviço leva para a compra inteira).
 */
export function validateTransactionForm(
  values: TransactionFormValues,
  mode: 'create' | 'edit' = 'create',
): TransactionFormResult {
  const errors: TransactionFormErrors = {};
  const amount = parseBRL(values.amount);
  if (amount === null) errors.amount = 'Informe o valor em reais, ex.: 25,90.';
  else if (amount <= 0) errors.amount = 'O valor deve ser maior que zero.';
  if (values.categoryId === '') errors.categoryId = 'Escolha uma categoria.';

  const isCredit = values.paymentMethod === 'credit';
  const installments = isCredit && mode === 'create' ? toInstallments(values.installments) : 1;
  if (isCredit && mode === 'create' && (installments < 1 || installments > 48)) {
    errors.installments = 'Escolha de 1 a 48 parcelas.';
  }
  if (isCredit && values.cardId === '') errors.cardId = 'Escolha o cartão.';
  if (!isCredit && values.paid && values.accountId === '') {
    errors.accountId = values.kind === 'income' ? 'Em qual conta o dinheiro entrou?' : 'De qual conta o dinheiro saiu?';
  }
  const repeat = mode === 'create' ? values.repeat : 'none';
  const repeatUntil = repeat !== 'none' && values.repeatUntil !== '' ? values.repeatUntil : undefined;
  if (repeatUntil !== undefined && repeatUntil < values.date) {
    errors.repeatUntil = 'A data final precisa ser depois da primeira.';
  }

  const input: TransactionInput = {
    kind: values.kind,
    amount: amount !== null && amount > 0 ? amount : 1,
    date: values.date,
    description: values.description,
    categoryId: values.categoryId || 'sem-categoria',
    tagIds: values.tagIds,
    paymentMethod: values.paymentMethod,
    ...(isCredit ? { cardId: values.cardId || 'sem-cartao' } : {}),
    ...(!isCredit && values.accountId !== '' ? { accountId: values.accountId } : {}),
    ...(installments > 1 ? { installments } : {}),
    ...(repeat !== 'none'
      ? { recurrence: { frequency: repeat, ...(repeatUntil ? { endDate: repeatUntil } : {}) } }
      : {}),
    ...(!isCredit ? { status: values.paid ? 'paid' : 'pending' } : {}),
  };

  const parsed = transactionInputSchema.safeParse(input);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const key = issue.path[0] as keyof TransactionFormValues | undefined;
      if (key !== undefined && key in values && errors[key] === undefined) errors[key] = issue.message;
    }
  }
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, input, repeat, repeatUntil };
}

/** Quantos meses à frente uma repetição é lançada de uma vez (mesmo horizonte das dívidas recorrentes). */
export const RECURRENCE_HORIZON_MONTHS = 12;

/**
 * Datas de um lançamento que se repete, a partir da primeira, dentro do horizonte e até a data final.
 * Mensal mantém o dia (limitado ao fim do mês); anual só cabe uma vez em 12 meses.
 */
export function recurrenceDates(
  start: IsoDate,
  repeat: Repeat,
  until?: IsoDate,
  horizonMonths = RECURRENCE_HORIZON_MONTHS,
): IsoDate[] {
  if (repeat !== 'monthly') return [start];
  const day = Number(start.slice(8, 10));
  const dates: IsoDate[] = [];
  for (let i = 0; i < horizonMonths; i++) {
    const date = dateInMonth(addMonthsToMonth(monthOf(start), i), day);
    if (until !== undefined && date > until) break;
    dates.push(date);
  }
  return dates;
}

/** Um lançamento por data da repetição: só o primeiro leva o status escolhido; os próximos nascem pendentes. */
export function expandRecurrence(input: TransactionInput, repeat: Repeat, until?: IsoDate): TransactionInput[] {
  return recurrenceDates(input.date, repeat, until).map((date, index) =>
    index === 0 ? input : { ...input, date, ...(input.paymentMethod === 'credit' ? {} : { status: 'pending' }) },
  );
}

export interface PlannedInstallment {
  n: number;
  amount: Cents;
  invoiceMonth: YearMonth;
  dueDate: IsoDate;
}

/** Onde cada parcela cai: valor (sobra na 1ª), fatura e vencimento, pelas regras do cartão. */
export function installmentPlan(
  amount: Cents,
  count: number,
  purchaseDate: IsoDate,
  card: Pick<Card, 'closingDay' | 'dueDay' | 'rules'>,
): PlannedInstallment[] {
  if (amount < count || count < 1) return [];
  return splitInstallments(amount, count).map((value, index) => {
    const invoiceMonth = invoiceMonthForCard(purchaseDate, card, index);
    return { n: index + 1, amount: value, invoiceMonth, dueDate: dueDateOf(card, invoiceMonth) };
  });
}
