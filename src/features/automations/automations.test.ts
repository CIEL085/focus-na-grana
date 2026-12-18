import { describe, expect, it } from 'vitest';

import type { FoxMessage, ImportRow } from '@/types/automations';
import type { Category } from '@/types/entities';

import {
  alertsWithoutChannel,
  categoriesForRow,
  confirmBlocker,
  foxSpeech,
  importStatusText,
  resultText,
  settingsToFormValues,
  summarizeReview,
  unreadFoxMessages,
  validateAutomationsForm,
  validCategoryId,
} from './automations-view';

const form = settingsToFormValues({
  emailEnabled: true,
  telegramEnabled: false,
  alertsEnabled: true,
  leadDays: 3,
  alertHour: 8,
  aiTipsEnabled: false,
  yieldEnabled: false,
});

describe('formulário das automações', () => {
  it('converte as configurações e devolve o patch com números', () => {
    expect(form).toMatchObject({ leadDays: '3', alertHour: '8', telegramChatId: '' });
    expect(validateAutomationsForm(form)).toEqual({
      ok: true,
      patch: {
        emailEnabled: true,
        telegramEnabled: false,
        telegramChatId: null,
        alertsEnabled: true,
        leadDays: 3,
        alertHour: 8,
        aiTipsEnabled: false,
        yieldEnabled: false,
      },
    });
  });

  it('Telegram ligado exige o chat id, só com números (grupo começa com "-")', () => {
    const missing = validateAutomationsForm({ ...form, telegramEnabled: true });
    expect(missing).toMatchObject({
      ok: false,
      errors: { telegramChatId: 'Informe o número do chat para ligar o Telegram.' },
    });
    const bad = validateAutomationsForm({ ...form, telegramEnabled: true, telegramChatId: '@meu_bot' });
    expect(bad.ok).toBe(false);
    expect(!bad.ok && bad.errors.telegramChatId).toContain('só números');
    expect(validateAutomationsForm({ ...form, telegramEnabled: true, telegramChatId: ' -100123 ' })).toMatchObject({
      ok: true,
      patch: { telegramChatId: '-100123' },
    });
  });

  it('antecedência e hora fora do limite são recusadas', () => {
    expect(validateAutomationsForm({ ...form, leadDays: '31', alertHour: '24' })).toMatchObject({
      ok: false,
      errors: { leadDays: 'De 0 a 30 dias.', alertHour: 'Hora de 0 a 23.' },
    });
  });

  it('avisa quando os alertas estão ligados sem nenhum canal', () => {
    expect(alertsWithoutChannel({ alertsEnabled: true, emailEnabled: false, telegramEnabled: false })).toBe(true);
    expect(alertsWithoutChannel({ alertsEnabled: true, emailEnabled: true, telegramEnabled: false })).toBe(false);
    expect(alertsWithoutChannel({ alertsEnabled: false, emailEnabled: false, telegramEnabled: false })).toBe(false);
  });
});

describe('dicas do Fox por IA', () => {
  const msg = (over: Partial<FoxMessage>): FoxMessage => ({
    id: 'm',
    week: '2026-W51',
    position: 1,
    title: 'Revise as assinaturas',
    body: 'Vale conferir o que ainda faz sentido para você.',
    expiresAt: '2027-01-01T00:00:00Z',
    createdAt: '2026-12-14T09:00:00Z',
    ...over,
  });

  it('a fala junta título e texto e corta no balão sem quebrar palavra', () => {
    expect(foxSpeech(msg({}))).toBe('Revise as assinaturas: Vale conferir o que ainda faz sentido para você.');
    const long = foxSpeech(msg({ body: 'palavra '.repeat(80) }), 100);
    expect(long.length).toBeLessThanOrEqual(100);
    expect(long.endsWith('…')).toBe(true);
    expect(long).not.toMatch(/palav…$/);
  });

  it('o Fox só fala as não lidas', () => {
    const list = [msg({ id: 'a' }), msg({ id: 'b', readAt: '2026-12-15T10:00:00Z' })];
    expect(unreadFoxMessages(list).map((m) => m.id)).toEqual(['a']);
    expect(unreadFoxMessages(undefined)).toEqual([]);
  });
});

describe('revisão do extrato', () => {
  const cat = (id: string, kind: Category['kind'], archived = false): Category =>
    ({ id, name: id, kind, archived, color: '#000000', icon: 'x', order: 0 }) as Category;
  const categories = [
    cat('comida', 'expense'),
    cat('salario', 'income'),
    cat('velha', 'expense', true),
    cat('invest', 'investment'),
  ];
  const row = (over: Partial<ImportRow>): ImportRow => ({
    id: 'r',
    jobId: 'j',
    position: 0,
    date: '2026-12-01',
    description: 'Mercado',
    amount: -4590,
    selected: true,
    ...over,
  });

  it('só oferece categorias do sentido da linha (e inverter troca o sentido)', () => {
    expect(categoriesForRow(categories, row({}), false).map((c) => c.id)).toEqual(['comida']);
    expect(categoriesForRow(categories, row({ amount: 1000 }), false).map((c) => c.id)).toEqual(['salario']);
    expect(categoriesForRow(categories, row({ amount: 1000 }), true).map((c) => c.id)).toEqual(['comida']);
  });

  it('a categoria sugerida só vale se serve ao sentido atual', () => {
    expect(validCategoryId(row({ categoryId: 'comida' }), categories, false)).toBe('comida');
    expect(validCategoryId(row({ categoryId: 'comida' }), categories, true)).toBeUndefined();
    expect(validCategoryId(row({ categoryId: 'velha' }), categories, false)).toBeUndefined();
    expect(validCategoryId(row({}), categories, false)).toBeUndefined();
  });

  it('resume: ignora desmarcadas, soma entradas e saídas e conta as sem categoria', () => {
    const rows = [
      row({ id: '1', amount: -1000, categoryId: 'comida' }),
      row({ id: '2', amount: -500 }),
      row({ id: '3', amount: 2000, categoryId: 'salario' }),
      row({ id: '4', amount: -9999, selected: false }),
    ];
    expect(summarizeReview(rows, categories, false)).toEqual({
      total: 4,
      selected: 3,
      missingCategory: 1,
      income: 2000,
      expenses: 1500,
    });
    // Invertido: o -1000 vira entrada e perde a categoria (de despesa), o +2000 vira saída.
    expect(summarizeReview(rows, categories, true)).toMatchObject({ missingCategory: 3, income: 1500, expenses: 2000 });
  });

  it('diz por que não dá para confirmar', () => {
    const ok = { total: 3, selected: 3, missingCategory: 0, income: 0, expenses: 0 };
    expect(confirmBlocker(ok, undefined)).toBe('Escolha a conta que vai receber os lançamentos.');
    expect(confirmBlocker({ ...ok, selected: 0 }, 'acc')).toBe('Marque ao menos um lançamento.');
    expect(confirmBlocker({ ...ok, missingCategory: 1 }, 'acc')).toBe('Falta escolher a categoria de 1 lançamento.');
    expect(confirmBlocker({ ...ok, missingCategory: 2 }, 'acc')).toBe('Falta escolher a categoria de 2 lançamentos.');
    expect(confirmBlocker(ok, 'acc')).toBeNull();
  });

  it('textos de status e de resultado', () => {
    expect(importStatusText({ status: 'ready' }).label).toBe('Pronto para revisar');
    expect(resultText({ created: 38, skipped: 2, ignored: 1 })).toBe(
      'Importei 38 lançamentos. 2 já estavam na conta e foram pulados; 1 linha desmarcada ficou de fora.',
    );
    expect(resultText({ created: 1, skipped: 0, ignored: 0 })).toBe('Importei 1 lançamento.');
  });
});
