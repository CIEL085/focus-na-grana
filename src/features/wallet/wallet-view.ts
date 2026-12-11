/** Lógica pura da carteira: evolução do total no mês e formulário de conta. */
import { accountBalanceEvents, type LedgerData } from '@/lib/balances';
import { dateInMonth, daysInMonth, monthOf } from '@/lib/dates';
import { formatBRL, parseBRL } from '@/lib/money';
import type { Account, AccountType, Cents, IsoDate, YearMonth } from '@/types/entities';
import { accountInputSchema, type AccountInput } from '@/types/schemas';

export const ACCOUNT_TYPE_LABEL: Record<AccountType, string> = {
  checking: 'Conta corrente',
  savings: 'Poupança',
  digital: 'Conta digital',
  cash: 'Dinheiro em espécie',
  benefit: 'Vale-alimentação/refeição',
};

/** Ícones oferecidos no cadastro de conta, com o nome lido pelo leitor de tela. */
export const ACCOUNT_ICONS: readonly (readonly [icon: string, label: string])[] = [
  ['Landmark', 'Banco'],
  ['PiggyBank', 'Cofrinho'],
  ['Wallet', 'Carteira'],
  ['Banknote', 'Dinheiro'],
  ['Smartphone', 'Celular'],
  ['Ticket', 'Vale'],
];

export interface WalletPoint {
  date: IsoDate;
  total: Cents;
}

/**
 * Movimentos das contas que estão na carteira hoje (`includeInWallet` e não arquivadas), pelos mesmos eventos do
 * saldo (`accountBalanceEvents`), na data do lançamento. O modelo não guarda a data efetiva do pagamento: o que já
 * está pago com data futura conta hoje, como no saldo atual.
 */
function walletEvents(accounts: readonly Account[], ledger: LedgerData, today: IsoDate) {
  return accounts
    .filter((a) => a.includeInWallet && !a.archived)
    .flatMap((a) => [{ date: '', delta: a.initialBalance }, ...accountBalanceEvents(a.id, ledger)])
    .map((e) => (e.date > today ? { ...e, date: today } : e))
    .sort((a, b) => a.date.localeCompare(b.date));
}

/** Saldo de abertura do mês: total da carteira ao fim do dia anterior ao dia 1º. */
export function walletOpening(
  accounts: readonly Account[],
  ledger: LedgerData,
  month: YearMonth,
  today: IsoDate,
): Cents {
  const first = dateInMonth(month, 1);
  return walletEvents(accounts, ledger, today)
    .filter((e) => e.date < first)
    .reduce((sum, e) => sum + e.delta, 0);
}

/**
 * Total da carteira ao fim de cada dia do mês (até hoje, se for o mês corrente; mês futuro não tem pontos).
 * No mês corrente o último ponto é o total de hoje.
 */
export function walletSeries(
  accounts: readonly Account[],
  ledger: LedgerData,
  month: YearMonth,
  today: IsoDate,
): WalletPoint[] {
  if (month > monthOf(today)) return [];
  const lastDay = month === monthOf(today) ? Number(today.slice(8, 10)) : daysInMonth(month);
  const events = walletEvents(accounts, ledger, today);

  const points: WalletPoint[] = [];
  let total = 0;
  let next = 0;
  for (let day = 1; day <= lastDay; day++) {
    const date = dateInMonth(month, day);
    while (next < events.length && (events[next]?.date ?? '') <= date) {
      total += events[next]?.delta ?? 0;
      next++;
    }
    points.push({ date, total });
  }
  return points;
}

// ------------------------------------------------------------ formulário de conta

export interface AccountFormValues {
  name: string;
  type: AccountType;
  institution: string;
  /** Saldo inicial em reais (pode ser negativo, ex.: cheque especial). */
  initialBalance: string;
  color: string;
  icon: string;
  includeInWallet: boolean;
}

export type AccountFormErrors = Partial<Record<keyof AccountFormValues, string>>;

export function accountToFormValues(account: Account): AccountFormValues {
  return {
    name: account.name,
    type: account.type,
    institution: account.institution,
    initialBalance: formatBRL(account.initialBalance).replace('R$', '').trim(),
    color: account.color,
    icon: account.icon,
    includeInWallet: account.includeInWallet,
  };
}

export function validateAccountForm(
  values: AccountFormValues,
): { ok: true; input: AccountInput } | { ok: false; errors: AccountFormErrors } {
  const errors: AccountFormErrors = {};
  const balance = values.initialBalance.trim() === '' ? 0 : parseBRL(values.initialBalance);
  if (balance === null) errors.initialBalance = 'Informe o saldo em reais, ex.: 1.250,00.';
  const input: AccountInput = {
    name: values.name,
    type: values.type,
    institution: values.institution,
    initialBalance: balance ?? 0,
    color: values.color,
    icon: values.icon,
    includeInWallet: values.includeInWallet,
  };
  const parsed = accountInputSchema.safeParse(input);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const key = issue.path[0] as keyof AccountFormValues | undefined;
      if (key !== undefined && key in values && errors[key] === undefined) errors[key] = issue.message;
    }
  }
  return Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true, input };
}
