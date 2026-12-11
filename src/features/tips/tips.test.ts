import { describe, expect, it } from 'vitest';

import type { Tip } from '@/types/entities';

import {
  compoundInterest,
  monthlyRateOf,
  monthlyToReach,
  parseMonths,
  parsePercent,
  reservePlan,
} from './calculator-math';
import { CHECKLISTS, doneCount, sanitizeChecklistProgress, toggleItem } from './checklist-data';
import {
  averageExpensesFrom,
  filterTips,
  paragraphs,
  readingMinutes,
  tipLevel,
  tipsForYou,
  tipThemes,
  userStatusFrom,
} from './tips-view';

const tip = (id: string, tags: string[], title = `Dica ${id}`, body = 'Texto curto.'): Tip => ({
  id,
  title,
  body,
  tags,
});

describe('calculadora de juros compostos', () => {
  it('sem taxa é só a soma dos aportes', () => {
    const r = compoundInterest({ initial: 100_000, monthly: 10_000, ratePercent: 0, unit: 'month', months: 12 });
    expect(r.final).toBe(220_000);
    expect(r.invested).toBe(220_000);
    expect(r.interest).toBe(0);
    expect(r.points).toHaveLength(13);
    expect(r.points[0]).toEqual({ month: 0, invested: 100_000, total: 100_000 });
  });

  it('aplica a taxa mês a mês com aporte no fim do mês', () => {
    // 1000 a 1% por 2 meses + 100/mês: 1000·1,01² + 100·1,01 + 100 = 1221,10
    const r = compoundInterest({ initial: 100_000, monthly: 10_000, ratePercent: 1, unit: 'month', months: 2 });
    expect(r.final).toBe(122_110);
    expect(r.invested).toBe(120_000);
    expect(r.interest).toBe(2_110);
  });

  it('taxa ao ano vira a mensal equivalente', () => {
    expect(monthlyRateOf(12, 'year')).toBeCloseTo(Math.pow(1.12, 1 / 12) - 1, 12);
    const r = compoundInterest({ initial: 100_000, monthly: 0, ratePercent: 12, unit: 'year', months: 12 });
    expect(r.final).toBe(112_000);
  });
});

describe('quanto guardar por mês', () => {
  it('sem rendimento divide o que falta e arredonda para cima', () => {
    expect(monthlyToReach(100_000, 3, 0)).toBe(33_334);
    expect(monthlyToReach(100_000, 4, 0, 20_000)).toBe(20_000);
    expect(monthlyToReach(100_000, 4, 0, 200_000)).toBe(0);
  });

  it('com rendimento o aporte é menor e chega no alvo', () => {
    const rate = monthlyRateOf(1, 'month');
    const monthly = monthlyToReach(1_000_000, 24, rate);
    expect(monthly).toBeLessThan(Math.ceil(1_000_000 / 24));
    const reached = compoundInterest({ initial: 0, monthly, ratePercent: 1, unit: 'month', months: 24 }).final;
    expect(reached).toBeGreaterThanOrEqual(1_000_000);
    expect(reached - 1_000_000).toBeLessThan(100);
  });

  it('o que já está guardado também rende', () => {
    const rate = monthlyRateOf(1, 'month');
    expect(monthlyToReach(100_000, 12, rate, 100_000)).toBe(0);
    expect(monthlyToReach(200_000, 12, rate, 50_000)).toBeLessThan(monthlyToReach(200_000, 12, 0, 50_000));
  });

  it('taxa tão pequena que não rende em ponto flutuante cai na conta sem rendimento', () => {
    expect(monthlyToReach(1_000_000, 24, 1e-18)).toBe(monthlyToReach(1_000_000, 24, 0));
  });
});

describe('reserva de emergência', () => {
  it('alvo = despesas × meses, com o que falta e o progresso', () => {
    expect(reservePlan(300_000, 6, 600_000)).toEqual({ target: 1_800_000, missing: 1_200_000, progress: 1 / 3 });
    expect(reservePlan(300_000, 3, 1_000_000)).toEqual({ target: 900_000, missing: 0, progress: 1 });
    expect(reservePlan(0, 6, 0).progress).toBe(0);
  });

  it('média das despesas dos 3 meses antes do mês selecionado', () => {
    const flow = [100, 200, 300, 400, 999].map((expenses) => ({ expenses }));
    expect(averageExpensesFrom(flow)).toBe(300);
    expect(averageExpensesFrom([{ expenses: 5 }])).toBeNull();
  });
});

describe('leitura de campos', () => {
  it('percentual com vírgula ou ponto, de 0 a 100', () => {
    expect(parsePercent('1,5')).toBe(1.5);
    expect(parsePercent('0.8%')).toBe(0.8);
    expect(parsePercent('0')).toBe(0);
    expect(parsePercent('-1')).toBeNull();
    expect(parsePercent('abc')).toBeNull();
    expect(parsePercent('101')).toBeNull();
  });

  it('prazo inteiro entre 1 e 600 meses', () => {
    expect(parseMonths('12')).toBe(12);
    expect(parseMonths('0')).toBeNull();
    expect(parseMonths('1,5')).toBeNull();
    expect(parseMonths('601')).toBeNull();
  });
});

describe('biblioteca', () => {
  it('tema, nível e tempo de leitura saem das tags e do texto', () => {
    expect(tipThemes(tip('1', ['cartão', 'dívidas'])).map((t) => t.id)).toEqual(['dividas', 'cartao']);
    expect(tipLevel(tip('1', ['reserva']))).toBe('basic');
    expect(tipLevel(tip('1', ['renda fixa', 'renda variável']))).toBe('intermediate');
    expect(readingMinutes('uma frase')).toBe(1);
    expect(readingMinutes(Array.from({ length: 401 }, () => 'palavra').join(' '))).toBe(3);
  });

  it('busca sem acento e filtra por tema', () => {
    const tips = [
      tip('a', ['cartão'], 'Pague a fatura do cartão de crédito'),
      tip('b', ['reserva'], 'Reserva de emergência'),
      tip('c', ['liquidez'], 'Liquidez', 'Resgate rápido para emergência'),
    ];
    expect(filterTips(tips, { text: 'credito', theme: null }).map((t) => t.id)).toEqual(['a']);
    expect(filterTips(tips, { text: 'EMERGENCIA', theme: null }).map((t) => t.id)).toEqual(['b', 'c']);
    expect(filterTips(tips, { text: '', theme: 'reserva' }).map((t) => t.id)).toEqual(['b', 'c']);
    expect(filterTips(tips, { text: 'fatura', theme: 'reserva' })).toEqual([]);
  });

  it('separa parágrafos por linha em branco', () => {
    expect(paragraphs('Um.\n\n  Dois.\n\n\n')).toEqual(['Um.', 'Dois.']);
  });
});

describe('dicas para você', () => {
  const tips = [
    tip('r1', ['reserva']),
    tip('r2', ['reserva']),
    tip('c1', ['cartão']),
    tip('m1', ['metas']),
    tip('o1', ['orçamento']),
    tip('h1', ['hábitos']),
  ];
  const calm = { reserveMonths: 6, maxCardRatio: 0.2, goalsBehind: 0 };

  it('uma dica por situação, na ordem reserva, cartão, metas', () => {
    const picks = tipsForYou(tips, { reserveMonths: 0, maxCardRatio: 0.85, goalsBehind: 2 });
    expect(picks.map((p) => p.tip.id)).toEqual(['r1', 'c1', 'm1']);
    expect(picks[0]?.reason).toMatch(/ainda não tem reserva/);
    expect(picks[1]?.reason).toMatch(/85%/);
    expect(picks[2]?.reason).toMatch(/2 metas/);
  });

  it('sem despesas para medir não afirma que falta reserva', () => {
    const [pick] = tipsForYou(tips, { ...calm, reserveMonths: null });
    expect(pick?.tip.id).toBe('r1');
    expect(pick?.reason).not.toMatch(/não tem reserva/);
    expect(pick?.reason).toMatch(/despesas registradas/);
  });

  it('completa com a segunda da situação e depois com as de base', () => {
    expect(tipsForYou(tips, { ...calm, reserveMonths: 1.5 }).map((p) => p.tip.id)).toEqual(['r1', 'r2', 'o1']);
    expect(tipsForYou(tips, calm).map((p) => p.tip.id)).toEqual(['o1', 'h1', 'r1']);
  });

  it('sem despesa de referência conta como sem reserva; sem cartões não fala de cartão', () => {
    const status = userStatusFrom({
      cashFlow: [{ expenses: 0 }, { expenses: 0 }],
      investments: [],
      cards: [],
      goals: [
        { pace: 'behind', goal: { status: 'paused' } },
        { pace: 'behind', goal: { status: 'active' } },
      ],
    });
    expect(status).toEqual({ reserveMonths: null, maxCardRatio: null, goalsBehind: 1 });
  });

  it('meses de reserva = reserva / média das despesas', () => {
    const status = userStatusFrom({
      cashFlow: [{ expenses: 100_000 }, { expenses: 100_000 }, { expenses: 100_000 }, { expenses: 0 }],
      investments: [
        { type: 'emergency_reserve', currentAmount: 250_000 },
        { type: 'stocks', currentAmount: 999_999 },
      ],
      cards: [{ usedRatio: 0.4 }, { usedRatio: 0.9 }],
      goals: [],
    });
    expect(status).toEqual({ reserveMonths: 2.5, maxCardRatio: 0.9, goalsBehind: 0 });
  });
});

describe('checklists', () => {
  const list = CHECKLISTS[0];
  if (!list) throw new Error('sem checklist');

  it('marca sem repetir, desmarca e conta só itens que existem', () => {
    let p = toggleItem({}, list.id, 'orcamento', true);
    p = toggleItem(p, list.id, 'orcamento', true);
    p = toggleItem(p, list.id, 'item-que-saiu', true);
    expect(p[list.id]).toEqual(['orcamento', 'item-que-saiu']);
    expect(doneCount(list, p)).toBe(1);
    expect(doneCount(list, toggleItem(p, list.id, 'orcamento', false))).toBe(0);
  });

  it('lê o localStorage com segurança', () => {
    expect(sanitizeChecklistProgress(null)).toEqual({});
    expect(sanitizeChecklistProgress({ progress: 'x' })).toEqual({});
    expect(sanitizeChecklistProgress({ progress: { a: ['x', 1], b: 'y' } })).toEqual({ a: ['x'] });
  });

  it('ids únicos em cada lista', () => {
    for (const c of CHECKLISTS) expect(new Set(c.items.map((i) => i.id)).size).toBe(c.items.length);
  });
});
