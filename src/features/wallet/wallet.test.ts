import { describe, expect, it } from 'vitest';

import { walletTotal, type LedgerData } from '@/lib/balances';
import type { Account, Transaction } from '@/types/entities';

import { validateAccountForm, walletOpening, walletSeries } from './wallet-view';

const account = (id: string, patch: Partial<Account> = {}): Account => ({
  id,
  name: id,
  type: 'checking',
  institution: '',
  initialBalance: 10000,
  color: '#ff5722',
  icon: 'Landmark',
  includeInWallet: true,
  archived: false,
  ...patch,
});

const tx = (patch: Partial<Transaction>): Transaction => ({
  id: Math.random().toString(36),
  kind: 'variable',
  amount: 1000,
  date: '2026-12-02',
  description: 'x',
  categoryId: 'c',
  tagIds: [],
  paymentMethod: 'pix',
  accountId: 'a',
  status: 'paid',
  ...patch,
});

const ledger: LedgerData = {
  transactions: [
    tx({ kind: 'income', amount: 50000, date: '2026-11-30' }),
    tx({ amount: 2000, date: '2026-12-02' }),
    tx({ amount: 3000, date: '2026-12-03', accountId: 'b' }),
    // crédito e pendente não mexem no saldo
    tx({
      amount: 9999,
      date: '2026-12-02',
      paymentMethod: 'credit',
      accountId: undefined,
      cardId: 'k',
      status: 'pending',
    }),
    tx({ amount: 7777, date: '2026-12-02', status: 'pending' }),
  ],
  // transferência entre contas da carteira não muda o total
  transfers: [{ id: 't', fromAccountId: 'a', toAccountId: 'b', amount: 4000, date: '2026-12-02' }],
  balanceAdjustments: [{ id: 'j', accountId: 'a', amount: -500, date: '2026-12-03' }],
  invoicePayments: [
    { id: 'p', cardId: 'k', accountId: 'a', invoiceMonth: '2026-11', amount: 6000, date: '2026-12-03' },
  ],
};

describe('evolução na mesma linha do tempo do saldo', () => {
  const empty: LedgerData = { transactions: [], transfers: [], balanceAdjustments: [], invoicePayments: [] };

  it('o último ponto do mês atual bate com o total da carteira (lançamento pago com data futura entra hoje)', () => {
    const ledgerFuture: LedgerData = { ...empty, transactions: [tx({ amount: 2500, date: '2026-12-20' })] };
    const accounts = [account('a')];
    const series = walletSeries(accounts, ledgerFuture, '2026-12', '2026-12-03');
    expect(series.at(-1)?.total).toBe(walletTotal(accounts, ledgerFuture));
  });

  it('a variação do mês parte do saldo de abertura (o movimento do dia 1º conta)', () => {
    const ledgerDay1: LedgerData = {
      ...empty,
      transactions: [
        tx({ kind: 'income', amount: 10_000, date: '2026-12-01' }),
        tx({ kind: 'income', amount: 2_000, date: '2026-12-02' }),
      ],
    };
    const accounts = [account('a')];
    const opening = walletOpening(accounts, ledgerDay1, '2026-12', '2026-12-02');
    const last = walletSeries(accounts, ledgerDay1, '2026-12', '2026-12-02').at(-1)?.total ?? 0;
    expect(opening).toBe(10_000);
    expect(last - opening).toBe(12_000);
  });
});

describe('walletSeries', () => {
  it('total ao fim de cada dia até hoje, só com o que mexe no saldo', () => {
    const series = walletSeries(
      [account('a'), account('b'), account('x', { includeInWallet: false })],
      ledger,
      '2026-12',
      '2026-12-03',
    );
    // começo: 100 + 100 + 500 (ganho de novembro) = 70000
    expect(series).toEqual([
      { date: '2026-12-01', total: 70000 },
      { date: '2026-12-02', total: 68000 },
      { date: '2026-12-03', total: 68000 - 3000 - 500 - 6000 },
    ]);
  });

  it('mês passado vai até o último dia; mês futuro fica vazio', () => {
    expect(walletSeries([account('a')], ledger, '2026-11', '2026-12-03')).toHaveLength(30);
    expect(walletSeries([account('a')], ledger, '2027-01', '2026-12-03')).toEqual([]);
  });
});

describe('validateAccountForm', () => {
  const values = {
    name: 'Conta',
    type: 'checking' as const,
    institution: 'Banco',
    initialBalance: '-1.250,50',
    color: '#ff5722',
    icon: 'Landmark',
    includeInWallet: true,
  };

  it('aceita saldo negativo e vazio vira zero', () => {
    expect(validateAccountForm(values)).toMatchObject({ ok: true, input: { initialBalance: -125050 } });
    expect(validateAccountForm({ ...values, initialBalance: '' })).toMatchObject({
      ok: true,
      input: { initialBalance: 0 },
    });
  });

  it('mensagens de nome e saldo ilegível', () => {
    const result = validateAccountForm({ ...values, name: '', initialBalance: 'muito' });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors.name).toBe('Informe o nome da conta.');
    expect(result.errors.initialBalance).toMatch(/saldo/);
  });
});
