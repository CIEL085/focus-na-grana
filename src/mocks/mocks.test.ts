import { describe, expect, it } from 'vitest';

import {
  accountBalance,
  accountBalanceEvents,
  goalCurrentAmount,
  goalStatus,
  goalTargetAmount,
  invoiceTotal,
  monthSummary,
  walletTotal,
} from '@/lib';
import type { AppData } from '@/types';
import { appDataSchema } from '@/types/schemas';

import { generateMockData } from './generator';

/** Datas âncora variadas: dia 1, fim de mês, ano novo, mês curto e ano bissexto. */
const ANCHORS = ['2026-12-10', '2027-01-01', '2026-03-31', '2028-02-29', '2026-07-15'];

const pad2 = (n: number) => String(n).padStart(2, '0');

/** Implementação INDEPENDENTE (só aritmética) da regra de fatura, para conferir a de src/lib. */
function expectedInvoiceMonth(date: string, closingDay: number, index: number): string {
  const y = Number(date.slice(0, 4));
  const m = Number(date.slice(5, 7));
  const d = Number(date.slice(8, 10));
  const daysInThisMonth = new Date(y, m, 0).getDate();
  let monthIndex = y * 12 + (m - 1);
  if (d >= Math.min(closingDay, daysInThisMonth)) monthIndex += 1;
  monthIndex += index;
  return `${Math.floor(monthIndex / 12)}-${pad2((monthIndex % 12) + 1)}`;
}

/** Saldo recalculado do zero, sem usar src/lib/balances. */
function independentBalance(data: AppData, accountId: string): number {
  const account = data.accounts.find((a) => a.id === accountId);
  if (!account) throw new Error('conta inexistente');
  let balance = account.initialBalance;
  for (const t of data.transactions) {
    if (t.accountId !== accountId || t.status !== 'paid' || t.paymentMethod === 'credit') continue;
    balance += t.kind === 'income' ? t.amount : -t.amount;
  }
  for (const t of data.transfers) {
    if (t.toAccountId === accountId) balance += t.amount;
    if (t.fromAccountId === accountId) balance -= t.amount;
  }
  for (const a of data.balanceAdjustments) if (a.accountId === accountId) balance += a.amount;
  for (const p of data.invoicePayments) if (p.accountId === accountId) balance -= p.amount;
  return balance;
}

describe('mocks: forma geral', () => {
  const data = generateMockData({ today: '2026-12-10' });

  it('é determinístico', () => {
    expect(generateMockData({ today: '2026-12-10' })).toEqual(data);
  });

  it('muda com outra semente', () => {
    expect(generateMockData({ today: '2026-12-10', seed: 1 })).not.toEqual(data);
  });

  it('tem o conteúdo pedido na §7.5', () => {
    expect(data.accounts).toHaveLength(3);
    expect(data.accounts.map((a) => a.type).sort()).toEqual(['cash', 'checking', 'savings']);
    expect(data.cards.length).toBeGreaterThanOrEqual(3);
    expect(data.cards.length).toBeLessThanOrEqual(4);
    expect(new Set(data.cards.map((c) => c.texture)).size).toBe(data.cards.length);
    expect(data.debts).toHaveLength(2);
    expect(data.investments.length).toBeGreaterThanOrEqual(5);
    expect(data.investments.length).toBeLessThanOrEqual(6);
    expect(data.investments.some((i) => i.type === 'emergency_reserve')).toBe(true);
    expect(data.goals).toHaveLength(4);
    expect(new Set(data.goals.map((g) => g.fundingMode))).toEqual(
      new Set(['manual', 'monthly', 'linkedInvestments', 'linkedDebt']),
    );
    expect(data.tips.length).toBeGreaterThanOrEqual(20);
    for (const name of ['Moradia', 'Alimentação', 'Transporte', 'Lazer', 'Saúde', 'Educação', 'Assinaturas']) {
      expect(data.categories.some((c) => c.name === name && c.kind === 'expense')).toBe(true);
    }
    expect(data.categories.some((c) => c.kind === 'income')).toBe(true);
    expect(data.categories.some((c) => c.kind === 'investment')).toBe(true);
    for (const tag of ['ifood', 'mercado', 'restaurante', 'uber']) {
      expect(data.tags.some((t) => t.name === tag)).toBe(true);
    }
  });

  it('todos os IDs são UUID (como os criados pelo app), únicos e estáveis entre gerações', () => {
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
    const entities = [
      ...data.accounts,
      ...data.cards,
      ...data.categories,
      ...data.tags,
      ...data.transactions,
      ...data.debts,
      ...data.investments,
      ...data.goals,
      ...data.goalContributions,
      ...data.tips,
      ...data.transfers,
      ...data.balanceAdjustments,
      ...data.invoicePayments,
    ];
    const ids = entities.map((e) => e.id);
    for (const id of ids) expect(id).toMatch(uuid);
    expect(new Set(ids).size).toBe(ids.length);
    for (const t of data.transactions) if (t.purchaseId !== undefined) expect(t.purchaseId).toMatch(uuid);
    expect(generateMockData({ today: '2027-03-05' }).accounts.map((a) => a.id)).toEqual(data.accounts.map((a) => a.id));
  });

  it('o seed passa na validação do estado persistido, em várias datas âncora', () => {
    for (const today of ANCHORS) {
      const result = appDataSchema.safeParse(generateMockData({ today }));
      expect(result.success, today).toBe(true);
    }
  });

  it('compras no crédito já nascem com o mês da fatura gravado', () => {
    const credit = data.transactions.filter((t) => t.paymentMethod === 'credit');
    expect(credit.length).toBeGreaterThan(0);
    for (const t of credit) {
      const card = data.cards.find((c) => c.id === t.cardId);
      expect(t.invoiceMonth).toBe(expectedInvoiceMonth(t.date, card?.closingDay ?? 1, (t.installment?.n ?? 1) - 1));
    }
  });

  it('o prazo da meta do carro é o vencimento da ÚLTIMA parcela do financiamento', () => {
    const car = data.goals.find((g) => g.linkedDebtId !== undefined);
    // 48 parcelas, a 1ª há 34 meses: a 48ª vence 13 meses depois de dez/2026, no dia 10.
    expect(car?.deadline).toBe('2028-01-10');
    // a agenda anda junto com a data âncora (a 1ª parcela é sempre 34 meses antes do mês atual)
    const later = generateMockData({ today: '2027-01-01' });
    expect(later.goals.find((g) => g.linkedDebtId !== undefined)?.deadline).toBe('2028-02-10');
  });

  it('cartões guardam só os 4 últimos dígitos', () => {
    for (const card of data.cards) {
      expect(card.last4).toMatch(/^\d{4}$/);
      expect(Object.keys(card).sort()).toEqual(
        ['bank', 'brand', 'closingDay', 'dueDay', 'id', 'last4', 'limit', 'nickname', 'texture', 'theme'].sort(),
      );
    }
  });

  it('categorias têm cor hex e ícone, e dicas não citam ativos específicos', () => {
    for (const c of data.categories) {
      expect(c.color).toMatch(/^#[0-9A-Fa-f]{6}$/);
      expect(c.icon).toMatch(/^[A-Z][A-Za-z0-9]+$/);
    }
    for (const tip of data.tips) {
      expect(`${tip.title} ${tip.body}`).not.toMatch(/\b(PETR4|VALE3|BTC|bitcoin|ethereum)\b/i);
    }
  });

  it('dinheiro sempre em centavos inteiros', () => {
    const amounts = [
      ...data.transactions.map((t) => t.amount),
      ...data.accounts.map((a) => a.initialBalance),
      ...data.cards.map((c) => c.limit),
      ...data.investments.flatMap((i) => [i.investedAmount, i.currentAmount]),
      ...data.transfers.map((t) => t.amount),
      ...data.invoicePayments.map((p) => p.amount),
    ];
    expect(amounts.every(Number.isInteger)).toBe(true);
  });

  it('referências entre entidades existem', () => {
    const ids = {
      account: new Set(data.accounts.map((x) => x.id)),
      card: new Set(data.cards.map((x) => x.id)),
      category: new Set(data.categories.map((x) => x.id)),
      tag: new Set(data.tags.map((x) => x.id)),
      debt: new Set(data.debts.map((x) => x.id)),
      investment: new Set(data.investments.map((x) => x.id)),
      goal: new Set(data.goals.map((x) => x.id)),
    };
    for (const t of data.transactions) {
      expect(ids.category.has(t.categoryId)).toBe(true);
      for (const id of t.tagIds) expect(ids.tag.has(id)).toBe(true);
      if (t.accountId) expect(ids.account.has(t.accountId)).toBe(true);
      if (t.cardId) expect(ids.card.has(t.cardId)).toBe(true);
      if (t.debtId) expect(ids.debt.has(t.debtId)).toBe(true);
    }
    for (const g of data.goals) {
      for (const id of g.linkedInvestmentIds ?? []) expect(ids.investment.has(id)).toBe(true);
      if (g.linkedDebtId) expect(ids.debt.has(g.linkedDebtId)).toBe(true);
    }
    for (const c of data.goalContributions) expect(ids.goal.has(c.goalId)).toBe(true);
    for (const p of data.invoicePayments) {
      expect(ids.card.has(p.cardId)).toBe(true);
      expect(ids.account.has(p.accountId)).toBe(true);
    }
    expect(new Set(data.transactions.map((t) => t.id)).size).toBe(data.transactions.length);
  });
});

describe.each(ANCHORS)('mocks: números batem (hoje = %s)', (today) => {
  const data = generateMockData({ today });

  it('saldo de cada conta = inicial + entradas − saídas pagas por ela, e é positivo', () => {
    for (const account of data.accounts) {
      const balance = accountBalance(account, data);
      expect(balance).toBe(independentBalance(data, account.id));
      expect(balance).toBeGreaterThan(0);
    }
  });

  it('o saldo nunca fica negativo em nenhum ponto do histórico', () => {
    for (const account of data.accounts) {
      const events = accountBalanceEvents(account.id, data).sort(
        (a, b) => a.date.localeCompare(b.date) || b.delta - a.delta,
      );
      let running = account.initialBalance;
      for (const e of events) {
        running += e.delta;
        expect(running).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it('compra no crédito não sai da conta; sai quando a fatura é paga', () => {
    const credit = data.transactions.filter((t) => t.paymentMethod === 'credit');
    expect(credit.length).toBeGreaterThan(0);
    for (const t of credit) {
      expect(t.accountId).toBeUndefined();
      expect(t.cardId).toBeDefined();
    }
    expect(data.invoicePayments.length).toBeGreaterThan(0);
  });

  it('total da fatura = soma das parcelas do ciclo (regra recalculada à parte)', () => {
    for (const card of data.cards) {
      const byCycle = new Map<string, number>();
      for (const t of data.transactions) {
        if (t.cardId !== card.id || t.paymentMethod !== 'credit') continue;
        const month = expectedInvoiceMonth(t.date, card.closingDay, (t.installment?.n ?? 1) - 1);
        byCycle.set(month, (byCycle.get(month) ?? 0) + t.amount);
      }
      expect(byCycle.size).toBeGreaterThan(3);
      for (const [month, total] of byCycle) {
        expect(invoiceTotal(card, month, data.transactions)).toBe(total);
      }
    }
  });

  it('fatura paga tem pagamento igual ao total e todas as compras pagas; as demais ficam pendentes', () => {
    for (const card of data.cards) {
      for (const t of data.transactions.filter((x) => x.cardId === card.id && x.paymentMethod === 'credit')) {
        const month = expectedInvoiceMonth(t.date, card.closingDay, (t.installment?.n ?? 1) - 1);
        const payment = data.invoicePayments.find((p) => p.cardId === card.id && p.invoiceMonth === month);
        expect(t.status).toBe(payment ? 'paid' : 'pending');
        if (payment) expect(payment.amount).toBe(invoiceTotal(card, month, data.transactions));
      }
    }
    // pagamento de fatura é sempre de um mês com compras e antes de hoje
    for (const p of data.invoicePayments) expect(p.date < today).toBe(true);
  });

  it('parcelas de uma compra: mesma data e compra, numeração completa e soma coerente', () => {
    const groups = new Map<string, typeof data.transactions>();
    for (const t of data.transactions) {
      if (!t.purchaseId) continue;
      groups.set(t.purchaseId, [...(groups.get(t.purchaseId) ?? []), t]);
    }
    expect(groups.size).toBeGreaterThan(5);
    for (const parts of groups.values()) {
      const total = parts[0]?.installment?.total ?? 0;
      expect(parts).toHaveLength(total);
      expect(new Set(parts.map((p) => p.date)).size).toBe(1);
      expect(parts.map((p) => p.installment?.n).sort((a, b) => (a ?? 0) - (b ?? 0))).toEqual(
        Array.from({ length: total }, (_, i) => i + 1),
      );
      const amounts = parts.sort((a, b) => (a.installment?.n ?? 0) - (b.installment?.n ?? 0)).map((p) => p.amount);
      // centavos que sobram ficam na 1ª parcela
      expect(amounts[0]).toBeGreaterThanOrEqual(Math.max(...amounts.slice(1)));
      expect(Math.max(...amounts) - Math.min(...amounts)).toBeLessThan(total);
    }
  });

  it('tem histórico de 12 meses, mês atual misto, futuro pendente e conta atrasada', () => {
    const month = today.slice(0, 7);
    const incomeMonths = new Set(data.transactions.filter((t) => t.kind === 'income').map((t) => t.date.slice(0, 7)));
    expect(incomeMonths.size).toBeGreaterThanOrEqual(13);

    const past = data.transactions.filter((t) => t.date < today && t.paymentMethod !== 'credit');
    expect(past.filter((t) => t.status === 'paid').length).toBeGreaterThan(past.length * 0.9);

    const future = data.transactions.filter((t) => t.date.slice(0, 7) > month && t.kind === 'fixed');
    expect(future.length).toBeGreaterThan(10);
    expect(future.every((t) => t.status === 'pending')).toBe(true);

    expect(data.transactions.some((t) => t.status === 'overdue' && t.date < today)).toBe(true);

    const first = data.transactions.map((t) => t.date).sort()[0] ?? '';
    expect(first <= `${String(Number(today.slice(0, 4)) - 1)}-${today.slice(5, 7)}-31`).toBe(true);
  });

  it('o mês atual mistura pago e a pagar', () => {
    const summary = monthSummary(today.slice(0, 7), data, today);
    expect(summary.expenses.paid + summary.expenses.toPay).toBe(summary.expenses.total);
    expect(summary.expenses.toPay).toBeGreaterThan(0);
    expect(summary.income.total).toBeGreaterThan(0);
    // dia 1: ainda nada aconteceu no mês, mas as fixas já estão pendentes
    if (today.slice(8) !== '01') expect(summary.expenses.paid).toBeGreaterThan(0);
  });

  it('a carteira é a soma das contas', () => {
    const sum = data.accounts.reduce((s, a) => s + accountBalance(a, data), 0);
    expect(walletTotal(data.accounts, data)).toBe(sum);
    expect(sum).toBeGreaterThan(0);
  });

  it('dívidas: parcelas pagas coerentes com os lançamentos', () => {
    for (const debt of data.debts) {
      const txs = data.transactions.filter((t) => t.debtId === debt.id);
      expect(txs.length).toBeGreaterThan(12);
      for (const t of txs) {
        const n = t.installment?.n ?? 0;
        if (n <= debt.installmentsPaid) expect(['paid']).toContain(t.status);
        else expect(t.status).not.toBe('paid');
        expect(t.amount).toBe(debt.installmentAmount);
      }
      expect(debt.totalAmount).toBe(debt.installmentsTotal * debt.installmentAmount);
      expect(debt.installmentsPaid).toBeLessThan(debt.installmentsTotal);
    }
  });

  it('metas: uma concluída, uma atrasada e valores vindos de cada forma de alimentação', () => {
    const ctx = { contributions: data.goalContributions, investments: data.investments, debts: data.debts };
    const pace = new Map(
      data.goals.map((g) => {
        const current = goalCurrentAmount(g, ctx);
        const target = goalTargetAmount(g, data.debts);
        return [
          g.fundingMode,
          { current, target, pace: goalStatus(g, current, target, today), status: g.status },
        ] as const;
      }),
    );
    expect(pace.get('monthly')?.pace).toBe('done');
    expect(pace.get('monthly')?.status).toBe('done');
    expect(pace.get('manual')?.pace).toBe('behind');
    expect(pace.get('linkedInvestments')?.current).toBeGreaterThan(0);
    expect(pace.get('linkedDebt')?.current).toBeGreaterThan(0);
    expect(pace.get('linkedDebt')?.target).toBeGreaterThan(pace.get('linkedDebt')?.current ?? 0);
  });
});
