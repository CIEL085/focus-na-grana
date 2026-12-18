import { describe, expect, it } from 'vitest';

import type { InvoicePayment, Transaction } from '@/types/entities';

import { splitInstallments } from './money';
import {
  cardUsedLimit,
  currentInvoiceMonth,
  invoiceMonthOfTransaction,
  withInvoiceMonth,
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
    expect(invoiceStatus(card, '2026-12', [], '2026-12-10', 100)).toBe('open'); // fecha dia 25
    expect(invoiceStatus(card, '2026-12', [], '2026-12-25', 100)).toBe('closed'); // fechou hoje
    expect(invoiceStatus(card, '2026-12', [], '2027-01-05', 100)).toBe('closed'); // vence hoje
    expect(invoiceStatus(card, '2026-12', [], '2027-01-06', 100)).toBe('overdue');
    expect(invoiceStatus(card, '2026-11', payments, '2026-12-10', 100)).toBe('paid');
  });

  it('ciclo fechado sem lançamentos é "empty", nunca atrasado; antes do fechamento segue aberto', () => {
    expect(invoiceStatus(card, '2026-10', [], '2026-12-10', 0)).toBe('empty');
    expect(invoiceStatus(card, '2026-12', [], '2026-12-10', 0)).toBe('open');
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
    expect(cardUsedLimit(card, txs, [], '2026-12-10')).toBe(all);
    const paid: InvoicePayment[] = [
      { id: 'x', cardId: 'c1', accountId: 'a', invoiceMonth: '2026-10', amount: 10_000, date: '2026-11-05' },
    ];
    expect(cardUsedLimit(card, txs, paid, '2026-12-10')).toBe(all - 10_000);
  });
});

describe('limite usado e compras futuras', () => {
  it('não conta lançamento com data da compra depois de hoje (ex.: assinatura prevista)', () => {
    const txs = [
      credit({ id: 'hoje', date: '2026-12-10', amount: 5_000 }),
      credit({ id: 'futura', date: '2026-12-14', amount: 3_000 }),
    ];
    expect(cardUsedLimit(card, txs, [], '2026-12-10')).toBe(5_000);
    expect(cardUsedLimit(card, txs, [], '2026-12-14')).toBe(8_000);
  });

  it('parcelas futuras de uma compra JÁ feita continuam comprometendo o limite', () => {
    const txs = installments('p', '2026-12-10', 30_000, 3);
    expect(cardUsedLimit(card, txs, [], '2026-12-10')).toBe(30_000);
  });
});

describe('mês da fatura gravado no lançamento', () => {
  it('withInvoiceMonth grava o mês já considerando o número da parcela', () => {
    const [first, second] = installments('p', '2026-12-04', 20_000, 2).map((t) => withInvoiceMonth(t, card));
    expect(first?.invoiceMonth).toBe('2026-12');
    expect(second?.invoiceMonth).toBe('2027-01');
  });

  it('mudar o dia de fechamento não reclassifica lançamento que já tem o mês gravado', () => {
    const stored = withInvoiceMonth(credit({ id: 'a', date: '2026-12-04', amount: 10_000 }), card); // fecha dia 25 -> dez
    const newRule = { id: 'c1', closingDay: 3, dueDay: 5 };
    expect(invoiceMonthOfTransaction(stored, newRule)).toBe('2026-12');
    expect(invoiceTotal(newRule, '2026-12', [stored])).toBe(10_000);
    expect(invoiceTotal(newRule, '2027-01', [stored])).toBe(0);
    // sem o campo (dado antigo), vale a regra atual do cartão
    const legacy = credit({ id: 'b', date: '2026-12-04', amount: 10_000 });
    expect(invoiceMonthOfTransaction(legacy, newRule)).toBe('2027-01');
  });
});

describe('currentInvoiceMonth (fatura atual = a próxima a vencer)', () => {
  // Fecha dia 25, vence dia 5 do mês seguinte
  const nov = credit({ id: 'nov', date: '2026-11-10', amount: 10_000 }); // fatura 2026-11, vence 05/12/2026
  const dec = credit({ id: 'dec', date: '2026-12-10', amount: 20_000 }); // fatura 2026-12, vence 05/01/2027
  const jan = credit({ id: 'jan', date: '2026-12-26', amount: 30_000 }); // fatura 2027-01, vence 05/02/2027
  const paid = (month: string): InvoicePayment => ({
    id: `p-${month}`,
    cardId: 'c1',
    accountId: 'a1',
    invoiceMonth: month,
    amount: 1,
    date: '2026-12-01',
  });

  it('a fechada que ainda não venceu é a atual, mesmo com outra já aberta', () => {
    expect(currentInvoiceMonth(card, [dec, jan], [], '2026-12-27')).toBe('2026-12');
    // antes: a que fecha agora seria a de janeiro (compras a partir de 25/12)
    expect(invoiceMonthFor('2026-12-27', 25)).toBe('2027-01');
  });

  it('pagou a próxima a vencer: a atual passa para a seguinte', () => {
    expect(currentInvoiceMonth(card, [dec, jan], [paid('2026-12')], '2026-12-27')).toBe('2027-01');
  });

  it('fatura vencida e não paga não é a atual (segue como atrasada)', () => {
    expect(currentInvoiceMonth(card, [nov, dec], [], '2026-12-10')).toBe('2026-12');
    expect(currentInvoiceMonth(card, [nov, dec], [], '2026-12-01')).toBe('2026-11');
  });

  it('vence hoje ainda é a atual; no dia seguinte deixa de ser', () => {
    expect(currentInvoiceMonth(card, [nov, dec], [], '2026-12-05')).toBe('2026-11');
    expect(currentInvoiceMonth(card, [nov, dec], [], '2026-12-06')).toBe('2026-12');
  });

  it('sem fatura a vencer (tudo pago ou sem lançamentos), é a fatura aberta hoje', () => {
    expect(currentInvoiceMonth(card, [], [], '2026-12-27')).toBe('2027-01');
    expect(currentInvoiceMonth(card, [dec], [paid('2026-12')], '2026-12-27')).toBe('2027-01');
    expect(currentInvoiceMonth(card, [], [], '2026-12-10')).toBe('2026-12');
  });

  it('ignora lançamentos de outro cartão e os que não são de crédito', () => {
    const other = credit({ id: 'o', date: '2026-12-10', amount: 5_000, cardId: 'c2' });
    const debit = credit({ id: 'd', date: '2026-12-10', amount: 5_000, paymentMethod: 'debit' });
    expect(currentInvoiceMonth(card, [other, debit], [], '2026-12-27')).toBe('2027-01');
  });
});
