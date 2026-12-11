import { describe, expect, it } from 'vitest';

import type { GoalProgress } from '@/services/types';
import type { Goal, GoalContribution } from '@/types/entities';

import {
  contributionSeries,
  coverKey,
  currentMonthlyPace,
  displayStatus,
  emptyGoalForm,
  estimateCompletion,
  estimateText,
  filterCounts,
  filterGoals,
  goalToFormValues,
  milestoneMessage,
  monthTotals,
  moveId,
  nextMilestone,
  paceCountsThisMonth,
  parseMilestones,
  validateGoalForm,
} from './goals-view';

const goal = (over: Partial<Goal> = {}): Goal => ({
  id: 'g1',
  name: 'Viagem',
  targetAmount: 100_000,
  initialAmount: 10_000,
  deadline: '2027-06-30',
  createdAt: '2026-06-01',
  kind: 'trip',
  icon: 'Plane',
  color: '#A855F7',
  description: '',
  fundingMode: 'manual',
  milestones: [25, 50, 75, 100],
  priority: 1,
  status: 'active',
  ...over,
});

const progress = (over: Partial<Goal>, pace: GoalProgress['pace']): GoalProgress => ({
  goal: goal(over),
  current: 0,
  target: 100_000,
  progress: 0,
  monthlyNeeded: 0,
  pace,
  milestonesReached: [],
});

const contribution = (date: string, amount: number): GoalContribution => ({ id: date, goalId: 'g1', amount, date });

describe('status e filtros', () => {
  const list = [
    progress({ id: 'a' }, 'onTrack'),
    progress({ id: 'b' }, 'behind'),
    progress({ id: 'c', status: 'paused' }, 'behind'),
    progress({ id: 'd', status: 'archived' }, 'done'),
    progress({ id: 'e', status: 'done' }, 'done'),
  ];

  it('pausada e arquivada vencem o ritmo', () => {
    expect(list.map(displayStatus)).toEqual(['onTrack', 'behind', 'paused', 'archived', 'done']);
  });

  it('"Todas" esconde as arquivadas; cada filtro pega só o seu status', () => {
    expect(filterGoals(list, 'all').map((p) => p.goal.id)).toEqual(['a', 'b', 'c', 'e']);
    expect(filterGoals(list, 'behind').map((p) => p.goal.id)).toEqual(['b']);
    expect(filterGoals(list, 'archived').map((p) => p.goal.id)).toEqual(['d']);
    expect(filterCounts(list)).toMatchObject({ all: 4, onTrack: 1, behind: 1, paused: 1, archived: 1, done: 1 });
  });
});

describe('prioridade', () => {
  it('sobe e desce uma posição, sem sair da lista', () => {
    expect(moveId(['a', 'b', 'c'], 'b', -1)).toEqual(['b', 'a', 'c']);
    expect(moveId(['a', 'b', 'c'], 'b', 1)).toEqual(['a', 'c', 'b']);
    expect(moveId(['a', 'b', 'c'], 'a', -1)).toEqual(['a', 'b', 'c']);
    expect(moveId(['a', 'b', 'c'], 'c', 1)).toEqual(['a', 'b', 'c']);
  });
});

describe('marcos', () => {
  it('próximo marco e quanto falta para ele', () => {
    expect(nextMilestone([25, 50, 75, 100], 30_000, 100_000)).toEqual({ percent: 50, amount: 50_000, missing: 20_000 });
    expect(nextMilestone([100, 10], 0, 100_000)).toEqual({ percent: 10, amount: 10_000, missing: 10_000 });
    expect(nextMilestone([25, 50], 50_000, 100_000)).toBeNull();
  });

  it('arredonda o valor do marco para cima (nunca comemora antes da hora)', () => {
    expect(nextMilestone([33], 0, 1000)?.amount).toBe(330);
    expect(nextMilestone([33], 0, 1001)?.amount).toBe(331);
  });

  it('mensagem do Fox: conclusão vence; senão o maior marco cruzado', () => {
    expect(milestoneMessage('X', [25, 50], false)).toBe('Bateu 50% da meta X!');
    expect(milestoneMessage('X', [100], true)).toContain('concluída');
    expect(milestoneMessage('X', [], false)).toBeNull();
  });

  it('marcos personalizados: inteiros de 1 a 100, sem repetir, em ordem', () => {
    expect(parseMilestones('50, 10; 100 50')).toEqual([10, 50, 100]);
    expect(parseMilestones('25%, 75% e 100')).toEqual([25, 75, 100]);
    expect(parseMilestones('')).toBeNull();
    expect(parseMilestones('0, 50')).toBeNull();
    expect(parseMilestones('120')).toBeNull();
    expect(parseMilestones('12,5')).toEqual([5, 12]);
    expect(parseMilestones('abc')).toBeNull();
  });
});

describe('histórico acumulado', () => {
  it('começa no valor inicial e soma os aportes por dia', () => {
    const series = contributionSeries(goal(), [
      contribution('2026-08-10', 5_000),
      contribution('2026-07-01', 2_000),
      contribution('2026-08-10', 1_000),
    ]);
    expect(series).toEqual([
      { date: '2026-06-01', total: 10_000 },
      { date: '2026-07-01', total: 12_000 },
      { date: '2026-08-10', total: 18_000 },
    ]);
  });

  it('aporte no dia da criação vira o primeiro ponto (sem degrau duplicado)', () => {
    expect(contributionSeries(goal(), [contribution('2026-06-01', 500)])).toEqual([
      { date: '2026-06-01', total: 10_500 },
    ]);
  });

  it('com hoje, a linha segue reta até hoje', () => {
    expect(contributionSeries(goal(), [contribution('2026-07-01', 2_000)], '2026-12-11').at(-1)).toEqual({
      date: '2026-12-11',
      total: 12_000,
    });
    expect(contributionSeries(goal(), [], '2026-06-01')).toHaveLength(1);
  });

  it('soma do mês', () => {
    const list = [contribution('2026-08-10', 5_000), contribution('2026-08-31', 1_000), contribution('2026-09-01', 9)];
    expect(monthTotals(list, '2026-08')).toEqual({ total: 6_000, count: 2 });
  });
});

describe('projeção no ritmo atual', () => {
  it('ritmo: mensal usa o previsto; manual a média desde a criação; dívida a parcela', () => {
    expect(currentMonthlyPace(goal({ fundingMode: 'monthly', monthlyContribution: 40_000 }), 0, '2026-12-11')).toBe(
      40_000,
    );
    // guardou 60.000 em 6 meses (jun → dez)
    expect(currentMonthlyPace(goal(), 70_000, '2026-12-11')).toBe(10_000);
    expect(currentMonthlyPace(goal(), 10_000, '2026-12-11')).toBeNull();
    expect(currentMonthlyPace(goal({ fundingMode: 'linkedDebt' }), 0, '2026-12-11', { installmentAmount: 900 })).toBe(
      900,
    );
    expect(currentMonthlyPace(goal({ fundingMode: 'linkedInvestments' }), 50, '2026-12-11')).toBeNull();
  });

  it('data estimada: arredonda os meses para cima e compara com o prazo', () => {
    expect(estimateCompletion(70_000, 100_000, 10_000, '2027-06-30', '2026-12-11')).toEqual({
      kind: 'month',
      month: '2027-03',
      months: 3,
      onTime: true,
    });
    expect(estimateCompletion(70_000, 100_000, 7_000, '2027-02-28', '2026-12-11')).toMatchObject({
      month: '2027-05',
      onTime: false,
    });
    expect(estimateCompletion(100_000, 100_000, null, '2027-02-28', '2026-12-11')).toEqual({ kind: 'done' });
    expect(estimateCompletion(0, 100_000, 0, '2027-02-28', '2026-12-11')).toEqual({ kind: 'unknown' });
    expect(estimateCompletion(0, 100_000_000, 1, '2027-02-28', '2026-12-11')).toEqual({ kind: 'unknown' });
  });

  it('data estimada: o aporte ou a parcela que ainda cai neste mês conta no próprio mês', () => {
    // Empréstimo estudantil: 10 de 36 pagas, a de dezembro (dia 20) ainda vai vencer, a 36ª vence em 20/01/2029.
    expect(estimateCompletion(10 * 41_250, 36 * 41_250, 41_250, '2029-01-20', '2026-12-11', '2026-11')).toEqual({
      kind: 'month',
      month: '2029-01',
      months: 26,
      onTime: true,
    });
    // Meta mensal sem aporte em dezembro: dez 800, jan 900, fev 1.000 (como na Projeção).
    expect(estimateCompletion(70_000, 100_000, 10_000, '2027-06-30', '2026-12-11', '2026-11')).toMatchObject({
      month: '2027-02',
    });
  });

  it('o ritmo conta no mês atual só quando ainda falta o aporte ou a parcela dele', () => {
    const monthly = goal({ fundingMode: 'monthly', monthlyContribution: 10_000 });
    expect(paceCountsThisMonth(monthly, undefined, '2026-12-11')).toBe(true);
    expect(paceCountsThisMonth(monthly, '2026-11-05', '2026-12-11')).toBe(true);
    expect(paceCountsThisMonth(monthly, '2026-12-05', '2026-12-11')).toBe(false);
    const debtGoal = goal({ fundingMode: 'linkedDebt' });
    expect(paceCountsThisMonth(debtGoal, undefined, '2026-12-11', { dueDay: 20 })).toBe(true);
    expect(paceCountsThisMonth(debtGoal, undefined, '2026-12-11', { dueDay: 10 })).toBe(false);
    expect(paceCountsThisMonth(debtGoal, undefined, '2027-02-11', { dueDay: 31 })).toBe(true); // vence 28/02
    expect(paceCountsThisMonth(debtGoal, undefined, '2026-12-11')).toBe(false); // dívida não carregada
    expect(paceCountsThisMonth(goal(), undefined, '2026-12-11')).toBe(false); // manual: média
  });

  it('frase da previsão', () => {
    const text = estimateText({ kind: 'month', month: '2027-03', months: 3, onTime: true }, 'manual');
    expect(text).toContain('dentro do prazo');
    expect(text.toLowerCase()).toContain('março');
    expect(estimateText({ kind: 'unknown' }, 'linkedInvestments')).toContain('investimentos');
    expect(estimateText({ kind: 'unknown' }, 'linkedDebt')).toBe(
      'O progresso acompanha as parcelas pagas da dívida vinculada.',
    );
    expect(estimateText({ kind: 'done' }, 'manual')).toBe(
      'Meta alcançada. Que tal levar o mesmo valor por mês para a próxima meta?',
    );
    expect(estimateText({ kind: 'done' }, 'linkedInvestments')).toContain('bônus');
  });
});

describe('capa', () => {
  it('sem capa ou desconhecida usa o tipo; aceita outro tipo ou gradiente', () => {
    expect(coverKey({ kind: 'trip', cover: undefined })).toBe('trip');
    expect(coverKey({ kind: 'trip', cover: '' })).toBe('trip');
    expect(coverKey({ kind: 'trip', cover: 'https://x' })).toBe('trip');
    expect(coverKey({ kind: 'trip', cover: 'reserve' })).toBe('reserve');
    expect(coverKey({ kind: 'trip', cover: 'gradient' })).toBe('gradient');
  });
});

describe('formulário', () => {
  const today = '2026-12-11';
  const filled = { ...emptyGoalForm(today), name: 'Viagem', targetAmount: '5.000,00', initialAmount: '200' };

  it('padrão: prazo daqui a 12 meses, marcos 25/50/75/100', () => {
    const empty = emptyGoalForm('2026-01-31');
    expect(empty.deadline).toBe('2027-01-31');
    expect(emptyGoalForm('2027-02-28').deadline).toBe('2028-02-28');
    expect(empty.milestonesMode).toBe('default');
  });

  it('valida e converte para centavos', () => {
    const result = validateGoalForm(filled, today);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.input).toMatchObject({
        targetAmount: 500_000,
        initialAmount: 20_000,
        milestones: [25, 50, 75, 100],
      });
    }
  });

  it('erros de valor, prazo, aporte mensal, vínculos e marcos', () => {
    const result = validateGoalForm(
      {
        ...filled,
        targetAmount: '0',
        deadline: '2026-12-10',
        fundingMode: 'monthly',
        monthlyContribution: '',
        milestonesMode: 'custom',
        milestonesText: '150',
      },
      today,
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(Object.keys(result.errors).sort()).toEqual([
        'deadline',
        'milestonesText',
        'monthlyContribution',
        'targetAmount',
      ]);
    }
    const noInvestments = validateGoalForm({ ...filled, fundingMode: 'linkedInvestments' }, today);
    expect(noInvestments.ok ? null : noInvestments.errors.linkedInvestmentIds).toBe(
      'Vincule ao menos um investimento.',
    );
    const noDebt = validateGoalForm({ ...filled, fundingMode: 'linkedDebt', targetAmount: '' }, today);
    expect(noDebt.ok ? null : noDebt.errors).toEqual({ linkedDebtId: 'Escolha a dívida.' });
  });

  it('meta vinculada ignora o valor inicial; a de dívida não precisa de alvo', () => {
    const result = validateGoalForm(
      { ...filled, fundingMode: 'linkedDebt', targetAmount: '', initialAmount: 'xyz', linkedDebtId: 'd1' },
      today,
    );
    // undefined: o patch ignora, então editar a meta não apaga o ponto de partida gravado pelo serviço
    expect(result.ok && result.input).toMatchObject({ targetAmount: 0, linkedDebtId: 'd1' });
    expect(result.ok && result.input.initialAmount).toBeUndefined();
    expect(goalToFormValues(goal({ fundingMode: 'linkedDebt', initialAmount: 50_000 })).initialAmount).toBe('');
  });

  it('ida e volta da edição', () => {
    const g = goal({ milestones: [10, 100], monthlyContribution: 12_345, fundingMode: 'monthly', cover: 'gradient' });
    const values = goalToFormValues(g);
    expect(values).toMatchObject({
      targetAmount: '1.000,00',
      initialAmount: '100,00',
      monthlyContribution: '123,45',
      milestonesMode: 'custom',
      milestonesText: '10, 100',
      cover: 'gradient',
    });
    const result = validateGoalForm(values, g.createdAt);
    expect(result.ok && result.input).toMatchObject({
      targetAmount: 100_000,
      initialAmount: 10_000,
      monthlyContribution: 12_345,
      milestones: [10, 100],
    });
    expect(goalToFormValues(goal()).milestonesMode).toBe('default');
  });
});
