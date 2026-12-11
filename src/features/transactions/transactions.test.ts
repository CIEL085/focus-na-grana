import { describe, expect, it } from 'vitest';

import type { Card, Transaction } from '@/types/entities';

import {
  editedInstallmentPlan,
  emptyTransactionForm,
  expandRecurrence,
  installmentPlan,
  transactionPatch,
  recurrenceDates,
  validateTransactionForm,
  type TransactionFormValues,
} from './transaction-form';
import { canMarkPaid, statusMeta } from './transaction-view';

const base: TransactionFormValues = {
  ...emptyTransactionForm('variable', '2026-12-10'),
  amount: '1.234,56',
  description: 'Mercado',
  categoryId: 'cat-1',
  accountId: 'acc-1',
};

describe('validateTransactionForm', () => {
  it('pix pago vira TransactionInput em centavos com conta e status', () => {
    const result = validateTransactionForm(base);
    expect(result).toMatchObject({
      ok: true,
      input: {
        kind: 'variable',
        amount: 123456,
        paymentMethod: 'pix',
        accountId: 'acc-1',
        status: 'paid',
        tagIds: [],
      },
    });
  });

  it('crédito parcelado leva cartão e parcelas, sem conta nem status', () => {
    const result = validateTransactionForm({ ...base, paymentMethod: 'credit', cardId: 'card-1', installments: '3' });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.input).toMatchObject({ cardId: 'card-1', installments: 3 });
    expect(result.input).not.toHaveProperty('accountId');
    expect(result.input).not.toHaveProperty('status');
  });

  it('aponta valor ilegível, categoria, cartão e conta faltando', () => {
    const result = validateTransactionForm({ ...base, amount: 'abc', categoryId: '', description: ' ', accountId: '' });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors.amount).toMatch(/valor/);
    expect(result.errors.categoryId).toBe('Escolha uma categoria.');
    expect(result.errors.description).toBe('Informe a descrição.');
    expect(result.errors.accountId).toMatch(/conta/);

    const credit = validateTransactionForm({ ...base, paymentMethod: 'credit', cardId: '', installments: '60' });
    expect(credit.ok).toBe(false);
    if (credit.ok) return;
    expect(credit.errors.cardId).toBe('Escolha o cartão.');
    expect(credit.errors.installments).toMatch(/1 a 48/);
  });

  it('pendente pode ficar sem conta; edição ignora parcelas e repetição', () => {
    expect(validateTransactionForm({ ...base, paid: false, accountId: '' }).ok).toBe(true);
    const edit = validateTransactionForm({ ...base, repeat: 'monthly', installments: '5' }, 'edit');
    expect(edit).toMatchObject({ ok: true, repeat: 'none' });
    if (edit.ok) expect(edit.input).not.toHaveProperty('recurrence');
  });

  it('data final da repetição não pode vir antes da primeira', () => {
    const result = validateTransactionForm({ ...base, repeat: 'monthly', repeatUntil: '2026-11-01' });
    expect(result.ok).toBe(false);
  });
});

describe('recorrência', () => {
  it('mensal mantém o dia (limitado ao fim do mês) por 12 meses', () => {
    const dates = recurrenceDates('2026-01-31', 'monthly');
    expect(dates).toHaveLength(12);
    expect(dates.slice(0, 3)).toEqual(['2026-01-31', '2026-02-28', '2026-03-31']);
  });

  it('para na data final; anual e sem repetição lançam uma vez', () => {
    expect(recurrenceDates('2026-12-05', 'monthly', '2027-02-04')).toEqual(['2026-12-05', '2027-01-05']);
    expect(recurrenceDates('2026-12-05', 'yearly')).toEqual(['2026-12-05']);
    expect(recurrenceDates('2026-12-05', 'none')).toEqual(['2026-12-05']);
  });

  it('só a primeira ocorrência leva o status escolhido', () => {
    const result = validateTransactionForm({ ...base, kind: 'fixed', repeat: 'monthly', repeatUntil: '2027-01-31' });
    if (!result.ok) throw new Error('deveria validar');
    const all = expandRecurrence(result.input, result.repeat, result.repeatUntil);
    expect(all.map((i) => [i.date, i.status])).toEqual([
      ['2026-12-10', 'paid'],
      ['2027-01-10', 'pending'],
    ]);
  });
});

describe('installmentPlan', () => {
  const card: Pick<Card, 'closingDay' | 'dueDay' | 'rules'> = { closingDay: 25, dueDay: 5 };

  it('sobra de centavos na 1ª e cada parcela numa fatura seguida', () => {
    expect(installmentPlan(1000, 3, '2026-12-10', card)).toEqual([
      { n: 1, amount: 334, invoiceMonth: '2026-12', dueDate: '2027-01-05' },
      { n: 2, amount: 333, invoiceMonth: '2027-01', dueDate: '2027-02-05' },
      { n: 3, amount: 333, invoiceMonth: '2027-02', dueDate: '2027-03-05' },
    ]);
  });

  it('compra no dia do fechamento cai na fatura seguinte; valor pequeno demais não gera plano', () => {
    expect(installmentPlan(500, 1, '2026-12-25', card)[0]?.invoiceMonth).toBe('2027-01');
    expect(installmentPlan(2, 3, '2026-12-10', card)).toEqual([]);
  });

  it('data vazia/inválida ou parcelas fora de 1 a 48 (ou fracionárias) dão prévia vazia, sem exceção', () => {
    expect(installmentPlan(1000, 2, '', card)).toEqual([]);
    expect(installmentPlan(1000, 2, '2026-02-30', card)).toEqual([]);
    expect(installmentPlan(1000, 0.5, '2026-12-10', card)).toEqual([]);
    expect(installmentPlan(100_000, 49, '2026-12-10', card)).toEqual([]);
    expect(installmentPlan(1000, Number.NaN, '2026-12-10', card)).toEqual([]);
  });
});

describe('editedInstallmentPlan (editar uma parcela)', () => {
  const card: Pick<Card, 'closingDay' | 'dueDay' | 'rules'> = { closingDay: 20, dueDay: 5 };
  const third: Pick<Transaction, 'date' | 'cardId' | 'installment' | 'invoiceMonth'> = {
    date: '2026-01-10',
    cardId: 'k',
    installment: { n: 3, total: 3 },
    invoiceMonth: '2026-03',
  };

  it('mostra a fatura gravada da parcela, não a da 1ª', () => {
    expect(editedInstallmentPlan(third, 500, '2026-01-10', 'k', card)).toEqual([
      { n: 3, amount: 500, invoiceMonth: '2026-03', dueDate: '2026-04-05' },
    ]);
  });

  it('se a data muda, recalcula a partir da parcela n', () => {
    expect(editedInstallmentPlan(third, 500, '2026-01-25', 'k', card)[0]?.invoiceMonth).toBe('2026-04');
    expect(editedInstallmentPlan(third, 500, '', 'k', card)).toEqual([]);
  });
});

describe('transactionPatch', () => {
  it('fora do crédito sem conta manda accountId null (limpa a conta na edição)', () => {
    const result = validateTransactionForm({ ...base, accountId: '', paid: false }, 'edit');
    if (!result.ok) throw new Error('formulário deveria ser válido');
    expect(transactionPatch(result.input)).toMatchObject({ accountId: null, status: 'pending' });
    const withAccount = validateTransactionForm(base, 'edit');
    if (!withAccount.ok) throw new Error('formulário deveria ser válido');
    expect(transactionPatch(withAccount.input).accountId).toBe('acc-1');
  });
});

describe('statusMeta', () => {
  it('fala "recebido/previsto" no ganho e "na fatura" no crédito', () => {
    expect(statusMeta({ status: 'paid', kind: 'income', paymentMethod: 'pix' }).label).toBe('Recebido');
    expect(statusMeta({ status: 'pending', kind: 'income', paymentMethod: 'pix' }).label).toBe('Previsto');
    expect(statusMeta({ status: 'pending', kind: 'variable', paymentMethod: 'credit' }).label).toBe('Na fatura');
    expect(statusMeta({ status: 'overdue', kind: 'fixed', paymentMethod: 'debit' })).toEqual({
      label: 'Atrasado',
      tone: 'danger',
    });
  });

  it('crédito não se marca como pago fora da fatura', () => {
    expect(canMarkPaid({ paymentMethod: 'credit', status: 'pending' })).toBe(false);
    expect(canMarkPaid({ paymentMethod: 'pix', status: 'overdue' })).toBe(true);
  });
});
