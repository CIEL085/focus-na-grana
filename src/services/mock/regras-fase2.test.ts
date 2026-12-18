/**
 * Decisões da Fase 2 na camada mock: mês financeiro (`monthStartDay`), fuso (`timezone`), patrimônio com fatura
 * em aberto, fatura atual = próxima a vencer e cartão sem `theme`. As contas em si são testadas em `src/lib`.
 */
import { beforeEach, describe, expect, it } from 'vitest';

import { financialMonthEnd, financialMonthStart } from '@/lib/dates';
import { currentInvoiceMonth } from '@/lib/invoices';
import { monthSummary, netWorth } from '@/lib/balances';

import { ValidationError } from '../errors';
import { createMockServices } from './index';
import { configureMock, readState, STORAGE_KEY, type StorageLike } from './store';

const TODAY = '2026-12-10';

function memoryStorage(): StorageLike & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => void map.set(key, value),
    removeItem: (key) => void map.delete(key),
  };
}

let storage: ReturnType<typeof memoryStorage>;
let svc: ReturnType<typeof createMockServices>;

beforeEach(() => {
  storage = memoryStorage();
  configureMock({ latencyMs: 0, storage, today: () => TODAY });
  svc = createMockServices();
});

describe('mês financeiro nos serviços', () => {
  it('o resumo do mês usa o monthStartDay das Configurações', async () => {
    const calendar = await svc.reports.monthOverview('2026-12');
    await svc.settings.update({ monthStartDay: 15 });
    const financial = await svc.reports.monthOverview('2026-12');
    expect(financial.income.total).not.toBe(calendar.income.total);
    const expected = monthSummary('2026-12', readState(), TODAY, 15);
    expect(financial.income).toEqual(expected.income);
    expect(financial.expenses).toEqual(expected.expenses);
    expect(financial.invoices).toEqual(expected.invoices);
  });

  it('o fluxo de caixa e a lista de lançamentos seguem o mesmo mês financeiro', async () => {
    await svc.settings.update({ monthStartDay: 5 });
    const flow = await svc.reports.cashFlow('2026-12', 3);
    const state = readState();
    for (const point of flow) {
      expect(point.expenses).toBe(monthSummary(point.month, state, TODAY, 5).expenses.total);
    }
    const list = await svc.transactions.list({ month: '2026-12' });
    expect(list.length).toBeGreaterThan(0);
    for (const tx of list) {
      expect(tx.date >= financialMonthStart('2026-12', 5) && tx.date <= financialMonthEnd('2026-12', 5)).toBe(true);
    }
  });

  it('o dia de início precisa ficar entre 1 e 28', async () => {
    await expect(svc.settings.update({ monthStartDay: 29 })).rejects.toBeInstanceOf(ValidationError);
  });
});

describe('fuso horário', () => {
  it('novo dado já nasce com America/Sao_Paulo e aceita outro fuso da lista', async () => {
    expect((await svc.settings.get()).timezone).toBe('America/Sao_Paulo');
    expect((await svc.settings.update({ timezone: 'America/Manaus' })).timezone).toBe('America/Manaus');
    expect((await svc.settings.get()).timezone).toBe('America/Manaus');
  });

  it('fuso fora da lista é recusado', async () => {
    await expect(svc.settings.update({ timezone: 'Mars/Olympus' as never })).rejects.toBeInstanceOf(ValidationError);
  });

  it('dados salvos antes da Fase 2 (sem timezone, cartão com theme) continuam carregando', async () => {
    await svc.settings.get();
    const saved = JSON.parse(storage.map.get(STORAGE_KEY) ?? '{}') as {
      version: number;
      data: { settings: Record<string, unknown>; cards: Record<string, unknown>[] };
    };
    delete saved.data.settings.timezone;
    for (const card of saved.data.cards) card.theme = 'blue';
    storage.map.set(STORAGE_KEY, JSON.stringify(saved));
    configureMock({ latencyMs: 0, storage, today: () => TODAY }); // "recarrega"

    expect((await svc.settings.get()).timezone).toBe('America/Sao_Paulo');
    const cards = await svc.cards.list();
    expect(cards.length).toBeGreaterThan(0);
    for (const card of cards) expect(card).not.toHaveProperty('theme');
    expect(storage.map.has(`${STORAGE_KEY}-corrompido`)).toBe(false);
  });
});

describe('patrimônio e fatura atual', () => {
  it('o patrimônio desconta as faturas em aberto', async () => {
    const overview = await svc.reports.monthOverview('2026-12');
    const worth = await svc.reports.netWorth();
    expect(worth).toEqual(netWorth(readState(), TODAY));
    expect(worth.invoices).toBeGreaterThan(0);
    expect(worth.total).toBe(worth.wallet + worth.investments - worth.debts - worth.invoices);
    expect(overview.netWorth).toEqual(worth);
  });

  it('listWithUsage devolve a fatura atual = a próxima a vencer', async () => {
    const state = readState();
    const usage = await svc.cards.listWithUsage();
    expect(usage.length).toBeGreaterThan(0);
    for (const u of usage) {
      expect(u.currentInvoiceMonth).toBe(currentInvoiceMonth(u.card, state.transactions, state.invoicePayments, TODAY));
      // a atual nunca é uma fatura vencida e não paga
      const invoice = await svc.cards.getInvoice(u.card.id, u.currentInvoiceMonth);
      expect(invoice.status).not.toBe('overdue');
    }
  });
});
