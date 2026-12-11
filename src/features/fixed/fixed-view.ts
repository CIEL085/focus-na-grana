/** Lógica pura de /fixas: formulário de dívida e grade do calendário do mês. */
import { effectiveStatus } from '@/lib/balances';
import { dateInMonth, daysInMonth, parseIsoDate } from '@/lib/dates';
import { formatBRL, parseBRL } from '@/lib/money';
import type { Cents, Debt, DebtType, IsoDate, Transaction, YearMonth } from '@/types/entities';
import { debtInputSchema, type DebtInput } from '@/types/schemas';

export const DEBT_TYPE_LABEL: Record<DebtType, string> = {
  recurring: 'Recorrente',
  installment: 'Parcelamento',
  loan: 'Financiamento/empréstimo',
};

export interface DebtFormValues {
  name: string;
  type: DebtType;
  /** Valor da parcela em reais. */
  installmentAmount: string;
  installmentsTotal: string;
  installmentsPaid: string;
  /** Juros ao mês em %, ex.: "1,49" (opcional). */
  interestRate: string;
  dueDay: string;
  categoryId: string;
}

export type DebtFormErrors = Partial<Record<keyof DebtFormValues, string>>;

export const EMPTY_DEBT_FORM: DebtFormValues = {
  name: '',
  type: 'loan',
  installmentAmount: '',
  installmentsTotal: '',
  installmentsPaid: '0',
  interestRate: '',
  dueDay: '',
  categoryId: '',
};

export function debtToFormValues(debt: Debt): DebtFormValues {
  return {
    name: debt.name,
    type: debt.type,
    installmentAmount: formatBRL(debt.installmentAmount).replace('R$', '').trim(),
    installmentsTotal: String(debt.installmentsTotal),
    installmentsPaid: String(debt.installmentsPaid),
    interestRate: debt.interestRate === undefined ? '' : String(debt.interestRate).replace('.', ','),
    dueDay: String(debt.dueDay),
    categoryId: debt.categoryId,
  };
}

const int = (text: string) => (/^\d{1,3}$/.test(text.trim()) ? Number(text.trim()) : -1);

export function validateDebtForm(
  values: DebtFormValues,
): { ok: true; input: DebtInput } | { ok: false; errors: DebtFormErrors } {
  const errors: DebtFormErrors = {};
  const amount = parseBRL(values.installmentAmount);
  if (amount === null || amount <= 0) errors.installmentAmount = 'Informe o valor da parcela, ex.: 850,00.';
  const recurring = values.type === 'recurring';
  const total = recurring ? 0 : int(values.installmentsTotal);
  const paid = values.installmentsPaid.trim() === '' ? 0 : int(values.installmentsPaid);
  if (!recurring && total < 1) errors.installmentsTotal = 'Informe o total de parcelas.';
  if (paid < 0) errors.installmentsPaid = 'Use um número inteiro, ex.: 12.';
  const rateText = values.interestRate.trim().replace(',', '.');
  const rate = rateText === '' ? undefined : Number(rateText);
  if (rate !== undefined && !Number.isFinite(rate)) errors.interestRate = 'Use só números, ex.: 1,49.';
  if (values.categoryId === '') errors.categoryId = 'Escolha uma categoria.';

  const input: DebtInput = {
    name: values.name,
    type: values.type,
    installmentAmount: amount !== null && amount > 0 ? amount : 1,
    installmentsTotal: Math.max(total, 0),
    installmentsPaid: Math.max(paid, 0),
    ...(rate !== undefined && Number.isFinite(rate) ? { interestRate: rate } : {}),
    dueDay: /^\d{1,2}$/.test(values.dueDay.trim()) ? Number(values.dueDay.trim()) : 0,
    categoryId: values.categoryId || 'sem-categoria',
  };
  const parsed = debtInputSchema.safeParse(input);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const key = issue.path[0] as keyof DebtFormValues | undefined;
      if (key !== undefined && key in values && errors[key] === undefined) errors[key] = issue.message;
    }
  }
  return Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true, input };
}

/** Semanas do mês (domingo a sábado); dias de fora do mês são `null`. */
export function monthGrid(month: YearMonth): (IsoDate | null)[][] {
  const first = dateInMonth(month, 1);
  const lead = parseIsoDate(first).getDay();
  const cells: (IsoDate | null)[] = [
    ...Array.from({ length: lead }, () => null),
    ...Array.from({ length: daysInMonth(month) }, (_, i) => dateInMonth(month, i + 1)),
  ];
  while (cells.length % 7 !== 0) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, w) => cells.slice(w * 7, w * 7 + 7));
}

export interface DebtRemovalSummary {
  overdue: { count: number; amount: Cents };
  upcoming: { count: number; amount: Cents };
}

/** O que some ao excluir a dívida: todas as parcelas não pagas, vencidas (atrasadas) e futuras. */
export function debtRemovalSummary(
  installments: readonly Pick<Transaction, 'status' | 'date' | 'amount'>[],
  today: IsoDate,
): DebtRemovalSummary {
  const summary: DebtRemovalSummary = { overdue: { count: 0, amount: 0 }, upcoming: { count: 0, amount: 0 } };
  for (const tx of installments) {
    const status = effectiveStatus(tx, today);
    if (status === 'paid') continue;
    const bucket = status === 'overdue' ? summary.overdue : summary.upcoming;
    bucket.count++;
    bucket.amount += tx.amount;
  }
  return summary;
}
