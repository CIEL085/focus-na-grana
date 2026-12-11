import { describe, expect, it } from 'vitest';

import type { InvoicePayment, Transaction } from '@/types/entities';

import { splitInstallments } from './money';
import {
  cardUsedLimit,
  dueDateFor,
  futureInstallments,
  invoiceMonthFor,
  invoiceStatus,
  invoiceTotal,
  invoiceTransactions,
} from './invoices';

const card = { id: 'c1', closingDay: 25, dueDay: 5 };

function credit(partial: Partial<Transaction> & Pick<Transaction, 'id' | 'date' | 'amount'>): Transaction {
  return {
    kind: 'variable',
    description: 'compra',
    categoryId: 'cat',
    tagIds: [],
    paymentMethod: 'credit',
    cardId: 'c1',
    status: 'pending',
    ...partial,
  };
}

/** Gera as parcelas de uma compra como o serviço faz: uma Transaction por parcela. */
function installments(purchaseId: string, date: string, total: number, n: number): Transaction[] {
  return splitInstallments(total, n).map((amount, i) =>
    credit({ id: `${purchaseId}-${i + 1}`, date, amount, purchaseId, installment: { n: i + 1, total: n } }),
  );
}

describe('invoiceMonthFor', () => {
  it('compra antes do fechamento entra na fatura do mês', () => {
    expect(invoiceMonthFor('2026-12-24', 25)).toBe('2026-12');
    expect(invoiceMonthFor('2026-12-01', 25)).toBe('2026-12');
  });

  it('compra NO dia exato do fechamento vai para o mês seguinte', () => {
    expect(invoiceMonthFor('2026-12-25', 25)).toBe('2027-01');
  });

  it('compra depois do fechamento vai para o mês seguinte', () => {
    expect(invoiceMonthFor('2026-12-26', 25)).toBe('2027-01');
    expect(invoiceMonthFor('2026-12-31', 25)).toBe('2027-01');
  });

  it('fechamento no dia 31 em mês curto usa o último dia do mês', () => {
    // Fevereiro de 2027 tem 28 dias: o fechamento "31" acontece no dia 28.
    expect(invoiceMonthFor('2027-02-27', 31)).toBe('2027-02');
    expect(invoiceMonthFor('2027-02-28', 31)).toBe('2027-03');
    expect(invoiceMonthFor('2028-02-28', 31)).toBe('2028-02'); // bissexto: fecha no 29
    expect(invoiceMonthFor('2026-04-29', 31)).toBe('2026-04');
    expect(invoiceMonthFor('2026-04-30', 31)).toBe('2026-05');
  });

  it('parcelamento atravessando o ano', () => {
    // Compra 10/11, fecha dia 25: 1ª parcela na fatura de nov/26.
    expect(invoiceMonthFor('2026-11-10', 25, 0)).toBe('2026-11');
    expect(invoiceMonthFor('2026-11-10', 25, 1)).toBe('2026-12');
    expect(invoiceMonthFor('2026-11-10', 25, 2)).toBe('2027-01');
    expect(invoiceMonthFor('2026-11-10', 25, 11)).toBe('2027-10');
    // Compra depois do fechamento: 1ª parcela já cai em dez/26.
    expect(invoiceMonthFor('2026-11-26', 25, 0)).toBe('2026-12');
    expect(invoiceMonthFor('2026-12-30', 25, 1)).toBe('2027-02');
  });
});

describe('dueDateFor', () => {
  it('vencimento depois do fechamento fica no mesmo mês', () => {
    expect(dueDateFor('2026-12', 5, 12)).toBe('2026-12-12');
  });

  it('vencimento antes (ou no mesmo dia) do fechamento vai para o mês seguinte', () => {
    expect(dueDateFor('2026-12', 25, 5)).toBe('2027-01-05');
    expect(dueDateFor('2026-12', 10, 10)).toBe('2027-01-10');
  });

  it('dia 31 em mês curto', () => {
    expect(dueDateFor('2027-02', 20, 31)).toBe('2027-02-28');
    expect(dueDateFor('2027-01', 25, 31)).toBe('2027-01-31');
    expect(dueDateFor('2027-01', 28, 30)).toBe('2027-01-30');
    expect(dueDateFor('2027-01', 30, 15)).toBe('2027-02-15');
  });
});

describe('invoiceTotal', () => {
  it('soma as parcelas atribuídas ao ciclo', () => {
    const txs = [
      credit({ id: 'a', date: '2026-12-10', amount: 10_000 }), // fatura 2026-12
      credit({ id: 'b', date: '2026-12-25', amount: 5_000 }), // no fechamento -> 2027-01
      ...installments('p1', '2026-11-20', 10_001, 3), // 3.335 / 3.333 / 3.333 em 11, 12, 01
      credit({ id: 'other-card', date: '2026-12-10', amount: 999, cardId: 'c2' }),
      credit({ id: 'debit', date: '2026-12-10', amount: 777, paymentMethod: 'debit', cardId: undefined }),
    ];
    expect(invoiceTotal(card, '2026-11', txs)).toBe(3_335);
    expect(invoiceTotal(card, '2026-12', txs)).toBe(10_000 + 3_333);
    expect(invoiceTotal(card, '2027-01', txs)).toBe(5_000 + 3_333);
    expect(invoiceTransactions(card, '2026-12', txs).map((t) => t.id)).toEqual(['a', 'p1-2']);
  });

  it('o total das faturas de uma compra parcelada fecha com o valor da compra', () => {
    const txs = installments('p2', '2026-10-30', 123_457, 12);
    let sum = 0;
    for (let i = 0; i < 12; i++) {
      const month = invoiceMonthFor('2026-10-30', 25, i);
      sum += invoiceTotal(card, month, txs);
    }
    expect(sum).toBe(123_457);
  });
});

describe('invoiceStatus', () => {
  const payments: InvoicePayment[] = [
    { id: 'pay', cardId: 'c1', accountId: 'a1', invoiceMonth: '2026-11', amount: 1, date: '2026-12-05' },
  ];

  it('classifica aberta, fechada, vencida e paga', () => {
    expect(invoiceStatus(card, '2026-12', [], '2026-12-10')).toBe('open'); // fecha dia 25
    expect(invoiceStatus(card, '2026-12', [], '2026-12-25')).toBe('closed'); // fechou hoje
    expect(invoiceStatus(card, '2026-12', [], '2027-01-05')).toBe('closed'); // vence hoje
    expect(invoiceStatus(card, '2026-12', [], '2027-01-06')).toBe('overdue');
    expect(invoiceStatus(card, '2026-11', payments, '2026-12-10')).toBe('paid');
  });
});

describe('futureInstallments e limite usado', () => {
  const txs = [
    credit({ id: 'avista', date: '2026-12-10', amount: 4_000 }),
    ...installments('p3', '2026-12-10', 30_000, 3), // fatura aberta (2026-12) + 2 futuras
    ...installments('p4', '2026-10-05', 60_000, 6), // 10, 11, 12 | 01, 02, 03
  ];

  it('lista só as parcelas de faturas depois da aberta, agrupadas', () => {
    const future = futureInstallments(card, txs, '2026-12-10');
    expect(future.map((f) => f.invoiceMonth)).toEqual(['2027-01', '2027-02', '2027-03']);
    expect(future.map((f) => f.total)).toEqual([10_000 + 10_000, 10_000 + 10_000, 10_000]);
    expect(future[0]?.dueDate).toBe('2027-02-05'); // fecha 25/01, vence 05/02
  });

  it('depois do fechamento, a fatura "aberta" já é a do mês seguinte', () => {
    const future = futureInstallments(card, txs, '2026-12-25');
    expect(future.map((f) => f.invoiceMonth)).toEqual(['2027-02', '2027-03']);
  });

  it('limite usado = tudo que ainda não foi pago (inclui parcelas futuras)', () => {
    const all = 4_000 + 30_000 + 60_000;
    expect(cardUsedLimit(card, txs, [])).toBe(all);
    const paid: InvoicePayment[] = [
      { id: 'x', cardId: 'c1', accountId: 'a', invoiceMonth: '2026-10', amount: 10_000, date: '2026-11-05' },
    ];
    expect(cardUsedLimit(card, txs, paid)).toBe(all - 10_000);
  });
});
