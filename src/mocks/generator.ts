/**
 * Gerador determinístico dos dados fictícios (PLANEJAMENTO §7.5).
 *
 * - PRNG com semente fixa: mesma data âncora + mesma semente = mesmos dados.
 * - Ancorado no mês atual: 12 meses de histórico + o mês corrente + lançamentos futuros
 *   (fixas pendentes e parcelas já lançadas nas faturas futuras).
 * - Tudo inventado (bancos, nomes, valores). Cartões só com `last4`.
 *
 * Regras de coerência que os testes conferem (src/mocks/mocks.test.ts):
 * - O saldo inicial de cada conta é calculado DEPOIS de gerar todos os movimentos, de forma que
 *   o saldo atual fique no alvo e nunca fique negativo em nenhum ponto do histórico.
 * - Compra no crédito só vira "paga" quando existe `InvoicePayment` da fatura dela.
 * - Faturas com vencimento anterior a hoje estão pagas; as demais, pendentes.
 */
import { accountBalanceEvents } from '@/lib/balances';
import { addMonthsToMonth, dateInMonth, daysInMonth, monthOf, todayISO } from '@/lib/dates';
import { dueDateOf, invoiceMonthForCard, invoiceMonthOfTransaction, isCreditTransaction } from '@/lib/invoices';
import { splitInstallments } from '@/lib/money';
import type {
  Account,
  AppData,
  BalanceAdjustment,
  Card,
  Debt,
  Goal,
  GoalContribution,
  Investment,
  InvoicePayment,
  IsoDate,
  PaymentMethod,
  Transaction,
  TransactionKind,
  Transfer,
  YearMonth,
} from '@/types/entities';

import { CAT, DEFAULT_CATEGORIES, DEFAULT_TAGS, DEFAULT_TIPS, TAG } from './catalog';
import { createRng, seedUuid } from './prng';

export const MOCK_SEED = 20_260_101;

export interface GenerateOptions {
  /** Data âncora (padrão: hoje). */
  today?: IsoDate;
  seed?: number;
}

export const ACC = {
  checking: seedUuid('acc-corrente'),
  savings: seedUuid('acc-poupanca'),
  cash: seedUuid('acc-dinheiro'),
} as const;

export const CARD = {
  aurora: seedUuid('card-aurora'),
  nuvem: seedUuid('card-nuvem'),
  verde: seedUuid('card-verde'),
  agil: seedUuid('card-agil'),
} as const;

export const DEBT = { car: seedUuid('debt-carro'), student: seedUuid('debt-estudos') } as const;
export const INV = {
  reserve: seedUuid('inv-reserva'),
  cdb: seedUuid('inv-cdb'),
  treasury: seedUuid('inv-tesouro'),
  lci: seedUuid('inv-lci'),
  reits: seedUuid('inv-fundo-imobiliario'),
  stocks: seedUuid('inv-acoes'),
} as const;
export const GOAL = {
  trip: seedUuid('goal-viagem'),
  laptop: seedUuid('goal-entrada'),
  reserve: seedUuid('goal-reserva'),
  carPayoff: seedUuid('goal-quitar-carro'),
} as const;

const pad = (n: number, size = 4) => String(n).padStart(size, '0');

function buildCards(): Card[] {
  return [
    {
      id: CARD.aurora,
      nickname: 'Aurora Black',
      bank: 'Banco Aurora',
      brand: 'mastercard',
      last4: '4821',
      limit: 1_200_000,
      closingDay: 25,
      dueDay: 5,
      theme: 'black',
      texture: 'carbon',
    },
    {
      id: CARD.nuvem,
      nickname: 'Nuvem Platinum',
      bank: 'Banco Nuvem',
      brand: 'visa',
      last4: '7305',
      limit: 800_000,
      closingDay: 5,
      dueDay: 12,
      theme: 'silver',
      texture: 'brushed-metal',
    },
    {
      id: CARD.verde,
      nickname: 'Verde Mais',
      bank: 'Cooperativa Verde',
      brand: 'elo',
      last4: '1190',
      limit: 300_000,
      closingDay: 15,
      dueDay: 22,
      theme: 'green',
      texture: 'gradient-forest',
    },
    {
      id: CARD.agil,
      nickname: 'Ágil Digital',
      bank: 'Ágil Pay',
      brand: 'mastercard',
      last4: '6642',
      limit: 500_000,
      closingDay: 28,
      dueDay: 10,
      theme: 'orange',
      texture: 'focus-orange',
    },
  ];
}

export function generateMockData(options: GenerateOptions = {}): AppData {
  const today = options.today ?? todayISO();
  const rng = createRng(options.seed ?? MOCK_SEED);
  const currentMonth = monthOf(today);
  const firstMonth = addMonthsToMonth(currentMonth, -12);
  const lastFutureMonth = addMonthsToMonth(currentMonth, 3);
  const months: YearMonth[] = [];
  for (let m = firstMonth; m <= lastFutureMonth; m = addMonthsToMonth(m, 1)) months.push(m);

  const cards = buildCards();
  const cardById = new Map(cards.map((c) => [c.id, c]));

  // ------------------------------------------------------------ lançamentos
  const transactions: Transaction[] = [];
  let txSeq = 0;
  let purchaseSeq = 0;

  interface TxSpec {
    kind: TransactionKind;
    amount: number;
    date: IsoDate;
    description: string;
    categoryId: string;
    paymentMethod: PaymentMethod;
    tagIds?: string[];
    accountId?: string;
    cardId?: string;
    status?: Transaction['status'];
    monthlyRecurrence?: boolean;
    installment?: { n: number; total: number };
    purchaseId?: string;
    debtId?: string;
  }

  /** Pago se a data já passou; pendente se hoje ou futuro. Crédito começa pendente (a fatura decide). */
  const defaultStatus = (date: IsoDate, method: PaymentMethod): Transaction['status'] =>
    method !== 'credit' && date < today ? 'paid' : 'pending';

  function addTx(spec: TxSpec): Transaction {
    const creditCard =
      spec.paymentMethod === 'credit' && spec.cardId !== undefined ? cardById.get(spec.cardId) : undefined;
    const tx: Transaction = {
      id: seedUuid(`tx-${pad(++txSeq)}`),
      kind: spec.kind,
      amount: spec.amount,
      date: spec.date,
      description: spec.description,
      categoryId: spec.categoryId,
      tagIds: spec.tagIds ?? [],
      paymentMethod: spec.paymentMethod,
      status: spec.status ?? defaultStatus(spec.date, spec.paymentMethod),
      ...(spec.accountId !== undefined && { accountId: spec.accountId }),
      ...(spec.cardId !== undefined && { cardId: spec.cardId }),
      ...(spec.monthlyRecurrence === true && { recurrence: { frequency: 'monthly' as const } }),
      ...(spec.installment !== undefined && { installment: spec.installment }),
      ...(spec.purchaseId !== undefined && { purchaseId: spec.purchaseId }),
      ...(spec.debtId !== undefined && { debtId: spec.debtId }),
      // Mês da fatura gravado na criação, como o serviço faz (a fatura fechada não muda se o fechamento mudar).
      ...(creditCard && {
        invoiceMonth: invoiceMonthForCard(spec.date, creditCard, (spec.installment?.n ?? 1) - 1),
      }),
    };
    transactions.push(tx);
    return tx;
  }

  /** Compra no crédito (parcelada ou não): uma Transaction por parcela, mesma data da compra. */
  function addCreditPurchase(
    spec: Omit<TxSpec, 'kind' | 'paymentMethod' | 'accountId' | 'amount'> & { total: number; installments: number },
  ): void {
    const { total, installments, ...rest } = spec;
    const purchaseId = installments > 1 ? seedUuid(`purchase-${pad(++purchaseSeq)}`) : undefined;
    splitInstallments(total, installments).forEach((amount, i) => {
      addTx({
        ...rest,
        kind: 'variable',
        paymentMethod: 'credit',
        amount,
        ...(purchaseId !== undefined && { purchaseId, installment: { n: i + 1, total: installments } }),
      });
    });
  }

  const clampToToday = (date: IsoDate): IsoDate => (date > today ? today : date);
  const lastLivedDay = (m: YearMonth): number => (m === currentMonth ? Number(today.slice(8, 10)) : daysInMonth(m));
  const randomDay = (m: YearMonth): IsoDate => dateInMonth(m, rng.int(1, lastLivedDay(m)));
  /** No mês corrente só "viveu" parte do mês: escala a quantidade de gastos aleatórios. */
  const scaledCount = (m: YearMonth, n: number): number => Math.round((n * lastLivedDay(m)) / daysInMonth(m));

  // ---- Receitas e contas fixas (recorrentes)
  const fixedBills = [
    {
      description: 'Aluguel',
      day: 8,
      amount: 185_000,
      categoryId: CAT.moradia,
      method: 'pix' as const,
      tags: [TAG.essencial],
    },
    {
      description: 'Condomínio',
      day: 10,
      amount: 48_000,
      categoryId: CAT.moradia,
      method: 'debit' as const,
      tags: [TAG.essencial],
    },
    {
      description: 'Conta de energia',
      day: 15,
      amount: 19_500,
      variable: [14_000, 26_000] as const,
      categoryId: CAT.moradia,
      method: 'debit' as const,
      tags: [TAG.essencial],
    },
    {
      description: 'Internet fibra',
      day: 12,
      amount: 12_990,
      categoryId: CAT.moradia,
      method: 'debit' as const,
      tags: [TAG.essencial],
    },
    {
      description: 'Plano de celular',
      day: 18,
      amount: 7_990,
      categoryId: CAT.assinaturas,
      method: 'debit' as const,
      tags: [],
    },
    {
      description: 'Plano de saúde',
      day: 6,
      amount: 38_900,
      categoryId: CAT.saude,
      method: 'debit' as const,
      tags: [TAG.essencial],
    },
    {
      description: 'Curso de idiomas',
      day: 7,
      amount: 28_900,
      categoryId: CAT.educacao,
      method: 'pix' as const,
      tags: [],
    },
  ];

  const subscriptions = [
    {
      description: 'StreamFlix',
      day: 9,
      amount: 3_990,
      cardId: CARD.nuvem,
      categoryId: CAT.assinaturas,
      tags: [TAG.streaming],
    },
    {
      description: 'MúsicaMais',
      day: 14,
      amount: 2_190,
      cardId: CARD.aurora,
      categoryId: CAT.assinaturas,
      tags: [TAG.streaming],
    },
    {
      description: 'NuvemDrive 200 GB',
      day: 21,
      amount: 1_990,
      cardId: CARD.agil,
      categoryId: CAT.assinaturas,
      tags: [],
    },
    {
      description: 'Academia Corpo & Mente',
      day: 3,
      amount: 11_990,
      cardId: CARD.aurora,
      categoryId: CAT.saude,
      tags: [],
    },
  ];

  for (const m of months) {
    const isFuture = m > currentMonth;

    // Salário (aumento há 6 meses) e 13º
    const salaryRaised = m >= addMonthsToMonth(currentMonth, -6);
    addTx({
      kind: 'income',
      amount: salaryRaised ? 820_000 : 780_000,
      date: dateInMonth(m, 5),
      description: 'Salário',
      categoryId: CAT.salario,
      paymentMethod: 'pix',
      accountId: ACC.checking,
      monthlyRecurrence: true,
      tagIds: [TAG.essencial],
    });
    const calendarMonth = Number(m.slice(5, 7));
    if (calendarMonth === 11) {
      addTx({
        kind: 'income',
        amount: 410_000,
        date: dateInMonth(m, 28),
        description: '13º salário (1ª parcela)',
        categoryId: CAT.salario,
        paymentMethod: 'pix',
        accountId: ACC.checking,
      });
    }
    if (calendarMonth === 12) {
      addTx({
        kind: 'income',
        amount: 390_000,
        date: dateInMonth(m, 20),
        description: '13º salário (2ª parcela)',
        categoryId: CAT.salario,
        paymentMethod: 'pix',
        accountId: ACC.checking,
      });
    }

    for (const bill of fixedBills) {
      const amount = !isFuture && 'variable' in bill ? rng.int(bill.variable[0], bill.variable[1]) : bill.amount;
      addTx({
        kind: 'fixed',
        amount,
        date: dateInMonth(m, bill.day),
        description: bill.description,
        categoryId: bill.categoryId,
        paymentMethod: bill.method,
        accountId: ACC.checking,
        monthlyRecurrence: true,
        tagIds: bill.tags,
      });
    }

    // Assinaturas no cartão: até 2 meses à frente (futuras ficam pendentes na fatura futura)
    if (m <= addMonthsToMonth(currentMonth, 2)) {
      for (const sub of subscriptions) {
        addTx({
          kind: 'fixed',
          amount: sub.amount,
          date: dateInMonth(m, sub.day),
          description: sub.description,
          categoryId: sub.categoryId,
          paymentMethod: 'credit',
          cardId: sub.cardId,
          monthlyRecurrence: true,
          tagIds: sub.tags,
        });
      }
    }

    // O que vem abaixo é gasto/ganho "vivido": só existe até hoje.
    if (isFuture) continue;

    if (rng.chance(0.35)) {
      const date = randomDay(m);
      const amount = rng.int(60_000, 180_000);
      if (date <= today) {
        addTx({
          kind: 'income',
          amount,
          date,
          description: rng.pick(['Freela de design', 'Projeto de consultoria', 'Venda de itens usados']),
          categoryId: CAT.freelas,
          paymentMethod: 'pix',
          accountId: ACC.checking,
          status: 'paid',
        });
      }
    }

    interface Spend {
      description: readonly string[];
      count: readonly [number, number];
      amount: readonly [number, number];
      categoryId: string;
      tags: string[];
      /** Probabilidade de ser no crédito; o resto vai em `otherMethod`. */
      creditShare: number;
      cards: readonly string[];
      otherMethod: 'debit' | 'pix' | 'cash';
    }
    const spends: Spend[] = [
      {
        description: ['Supermercado Boa Compra', 'Mercadinho do Bairro', 'Atacado Preço Bom'],
        count: [3, 5],
        amount: [18_000, 42_000],
        categoryId: CAT.alimentacao,
        tags: [TAG.mercado, TAG.essencial],
        creditShare: 0.4,
        cards: [CARD.aurora],
        otherMethod: 'debit',
      },
      {
        description: ['iFood'],
        count: [5, 9],
        amount: [3_500, 8_500],
        categoryId: CAT.alimentacao,
        tags: [TAG.ifood],
        creditShare: 0.8,
        cards: [CARD.agil],
        otherMethod: 'pix',
      },
      {
        description: ['Uber'],
        count: [4, 8],
        amount: [1_400, 4_200],
        categoryId: CAT.transporte,
        tags: [TAG.uber],
        creditShare: 0.7,
        cards: [CARD.aurora],
        otherMethod: 'pix',
      },
      {
        description: ['Restaurante Sabor da Casa', 'Pizzaria Forno a Lenha', 'Hamburgueria Brasa'],
        count: [1, 3],
        amount: [6_000, 16_000],
        categoryId: CAT.alimentacao,
        tags: [TAG.restaurante],
        creditShare: 0.6,
        cards: [CARD.nuvem],
        otherMethod: 'debit',
      },
      {
        description: ['Padaria Pão Quente', 'Feira livre'],
        count: [1, 4],
        amount: [1_500, 5_000],
        categoryId: CAT.alimentacao,
        tags: [TAG.padaria],
        creditShare: 0,
        cards: [],
        otherMethod: 'cash',
      },
      {
        description: ['Farmácia Saúde Já'],
        count: [0, 2],
        amount: [2_500, 9_500],
        categoryId: CAT.saude,
        tags: [TAG.farmacia],
        creditShare: 0,
        cards: [],
        otherMethod: 'pix',
      },
      {
        description: ['Cinema', 'Show ao vivo', 'Parque de diversões'],
        count: [1, 2],
        amount: [4_000, 25_000],
        categoryId: CAT.lazer,
        tags: [TAG.cinema],
        creditShare: 0.9,
        cards: [CARD.nuvem, CARD.agil],
        otherMethod: 'pix',
      },
      {
        description: ['Posto Estrela'],
        count: [2, 3],
        amount: [18_000, 26_000],
        categoryId: CAT.transporte,
        tags: [TAG.combustivel],
        creditShare: 0,
        cards: [],
        otherMethod: 'debit',
      },
      {
        description: ['Loja de roupas Moda Leve', 'Livraria Folha Branca'],
        count: [0, 2],
        amount: [8_000, 30_000],
        categoryId: CAT.compras,
        tags: [],
        creditShare: 1,
        cards: [CARD.verde],
        otherMethod: 'debit',
      },
    ];

    for (const spend of spends) {
      const n = scaledCount(m, rng.int(spend.count[0], spend.count[1]));
      for (let k = 0; k < n; k++) {
        const date = randomDay(m);
        const amount = rng.int(spend.amount[0], spend.amount[1]);
        const description = rng.pick(spend.description);
        const onCredit = rng.chance(spend.creditShare);
        const cardId = spend.cards.length > 0 ? rng.pick(spend.cards) : undefined;
        if (date > today) continue;
        if (onCredit && cardId !== undefined) {
          addCreditPurchase({
            date,
            total: amount,
            installments: 1,
            description,
            categoryId: spend.categoryId,
            cardId,
            tagIds: spend.tags,
          });
        } else {
          const method = spend.otherMethod;
          addTx({
            kind: 'variable',
            amount,
            date,
            description,
            categoryId: spend.categoryId,
            paymentMethod: method,
            accountId: method === 'cash' ? ACC.cash : ACC.checking,
            tagIds: spend.tags,
            status: 'paid',
          });
        }
      }
    }

    // Compra parcelada aleatória pequena
    if (rng.chance(0.4)) {
      const date = randomDay(m);
      const total = rng.int(20_000, 90_000);
      const installments = rng.pick([2, 3, 4, 6]);
      const cardId = rng.pick([CARD.aurora, CARD.nuvem, CARD.verde, CARD.agil]);
      if (date <= today) {
        addCreditPurchase({
          date,
          total,
          installments,
          description: rng.pick(['Tênis de corrida', 'Fone de ouvido', 'Cadeira de escritório', 'Jogo de panelas']),
          categoryId: CAT.compras,
          cardId,
          tagIds: [TAG.parcelado],
        });
      }
    }
  }

  // ---- Compras parceladas âncora (atravessam o ano e deixam parcelas futuras)
  const anchoredPurchases = [
    {
      offset: -4,
      day: 12,
      description: 'Notebook novo',
      total: 389_900,
      n: 10,
      cardId: CARD.nuvem,
      categoryId: CAT.compras,
    },
    {
      offset: -7,
      day: 3,
      description: 'Geladeira',
      total: 329_900,
      n: 12,
      cardId: CARD.aurora,
      categoryId: CAT.moradia,
    },
    {
      offset: -1,
      day: 18,
      description: 'Passagens aéreas (Nordeste)',
      total: 264_000,
      n: 6,
      cardId: CARD.nuvem,
      categoryId: CAT.lazer,
      tags: [TAG.viagem, TAG.parcelado],
    },
    {
      offset: -2,
      day: 22,
      description: 'Smartphone',
      total: 249_900,
      n: 12,
      cardId: CARD.agil,
      categoryId: CAT.compras,
    },
    {
      offset: 0,
      day: 2,
      description: 'Presente de aniversário',
      total: 36_001,
      n: 3,
      cardId: CARD.verde,
      categoryId: CAT.compras,
    },
    {
      offset: -9,
      day: 14,
      description: 'Curso online avançado',
      total: 119_000,
      n: 6,
      cardId: CARD.verde,
      categoryId: CAT.educacao,
    },
    { offset: -3, day: 27, description: 'Sofá', total: 214_000, n: 10, cardId: CARD.nuvem, categoryId: CAT.moradia },
  ];
  for (const p of anchoredPurchases) {
    const date = clampToToday(dateInMonth(addMonthsToMonth(currentMonth, p.offset), p.day));
    addCreditPurchase({
      date,
      total: p.total,
      installments: p.n,
      description: p.description,
      categoryId: p.categoryId,
      cardId: p.cardId,
      tagIds: p.tags ?? [TAG.parcelado],
    });
  }

  // ------------------------------------------------------------------ dívidas
  const debtSpecs = [
    {
      id: DEBT.car,
      name: 'Financiamento do carro',
      total: 48,
      amount: 89_000,
      startOffset: -34,
      dueDay: 10,
      rate: 1.39,
      categoryId: CAT.financiamentos,
    },
    {
      id: DEBT.student,
      name: 'Empréstimo estudantil',
      total: 36,
      amount: 41_250,
      startOffset: -10,
      dueDay: 20,
      rate: 0.9,
      categoryId: CAT.educacao,
    },
  ];
  const debts: Debt[] = debtSpecs.map((d) => {
    let paid = 0;
    for (let k = 1; k <= d.total; k++) {
      const m = addMonthsToMonth(currentMonth, d.startOffset + k - 1);
      const date = dateInMonth(m, d.dueDay);
      if (date < today) paid = k;
      if (m >= firstMonth && m <= lastFutureMonth) {
        addTx({
          kind: 'fixed',
          amount: d.amount,
          date,
          description: d.name,
          categoryId: d.categoryId,
          paymentMethod: 'debit',
          accountId: ACC.checking,
          installment: { n: k, total: d.total },
          debtId: d.id,
          tagIds: [TAG.essencial],
        });
      }
    }
    return {
      id: d.id,
      name: d.name,
      type: 'loan',
      totalAmount: d.total * d.amount,
      installmentAmount: d.amount,
      installmentsTotal: d.total,
      installmentsPaid: paid,
      interestRate: d.rate,
      dueDay: d.dueDay,
      categoryId: d.categoryId,
    };
  });

  // Pelo menos uma conta atrasada (para o Fox): a conta recorrente mais recente que já deveria ter sido paga.
  const overdueCandidates = ['Curso de idiomas', 'Internet fibra', 'Plano de celular'];
  const overdueBill = transactions
    .filter((t) => overdueCandidates.includes(t.description) && t.date < today)
    .sort((a, b) => b.date.localeCompare(a.date))[0];
  if (overdueBill) overdueBill.status = 'overdue';

  // ---------------------------------------------------- transferências e ajustes
  const transfers: Transfer[] = [];
  const balanceAdjustments: BalanceAdjustment[] = [];
  months.forEach((m) => {
    if (m > currentMonth) return;
    const toSavings = dateInMonth(m, 6);
    if (toSavings < today) {
      transfers.push({
        id: seedUuid(`trf-${pad(transfers.length + 1)}`),
        fromAccountId: ACC.checking,
        toAccountId: ACC.savings,
        amount: 80_000,
        date: toSavings,
        note: 'Guardar do mês',
      });
    }
    const withdraw = dateInMonth(m, 3);
    if (withdraw < today && Number(m.slice(5, 7)) % 2 === 0) {
      transfers.push({
        id: seedUuid(`trf-${pad(transfers.length + 1)}`),
        fromAccountId: ACC.checking,
        toAccountId: ACC.cash,
        amount: 30_000,
        date: withdraw,
        note: 'Saque',
      });
    }
    const yieldDate = dateInMonth(m, 1);
    if (yieldDate < today) {
      balanceAdjustments.push({
        id: seedUuid(`adj-${pad(balanceAdjustments.length + 1)}`),
        accountId: ACC.savings,
        amount: rng.int(9_000, 13_500),
        date: yieldDate,
        note: 'Rendimento do mês',
      });
    }
  });

  // -------------------------------------------------------- pagamento de faturas
  const invoicePayments: InvoicePayment[] = [];
  const invoiceKeys = new Set<string>();
  for (const tx of transactions) {
    const card = tx.cardId === undefined ? undefined : cardById.get(tx.cardId);
    if (card && isCreditTransaction(tx)) invoiceKeys.add(`${card.id}|${invoiceMonthOfTransaction(tx, card)}`);
  }
  for (const key of [...invoiceKeys].sort()) {
    const [cardId = '', invoiceMonth = ''] = key.split('|');
    const card = cardById.get(cardId);
    if (!card) continue;
    const due = dueDateOf(card, invoiceMonth);
    if (due >= today) continue;
    const invoiceTxs = transactions.filter(
      (t) => t.cardId === cardId && isCreditTransaction(t) && invoiceMonthOfTransaction(t, card) === invoiceMonth,
    );
    const amount = invoiceTxs.reduce((sum, t) => sum + t.amount, 0);
    invoicePayments.push({
      id: seedUuid(`pay-${pad(invoicePayments.length + 1)}`),
      cardId,
      accountId: ACC.checking,
      invoiceMonth,
      amount,
      date: due,
    });
    for (const t of invoiceTxs) t.status = 'paid';
  }

  transactions.sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));

  // --------------------------------------------------------------- investimentos
  const dateAt = (offset: number, day: number): IsoDate =>
    clampToToday(dateInMonth(addMonthsToMonth(currentMonth, offset), day));
  const investments: Investment[] = [
    {
      id: INV.reserve,
      name: 'Reserva de emergência',
      type: 'emergency_reserve',
      institution: 'Banco Aurora',
      investedAmount: 1_800_000,
      currentAmount: 1_924_050,
      date: dateAt(-11, 10),
      liquidity: 'daily',
      goal: 'Reserva de 6 meses',
    },
    {
      id: INV.cdb,
      name: 'CDB Aurora prazo fixo',
      type: 'cdb',
      institution: 'Banco Aurora',
      investedAmount: 1_000_000,
      currentAmount: 1_087_320,
      date: dateAt(-8, 5),
      maturity: dateInMonth(addMonthsToMonth(currentMonth, 8), 15),
      liquidity: 'at_maturity',
      goal: 'Viagem',
    },
    {
      id: INV.treasury,
      name: 'Título público pós-fixado',
      type: 'treasury',
      institution: 'Corretora Horizonte',
      investedAmount: 800_000,
      currentAmount: 845_610,
      date: dateAt(-10, 12),
      maturity: dateInMonth(addMonthsToMonth(currentMonth, 24), 1),
      liquidity: 'd1',
    },
    {
      id: INV.lci,
      name: 'LCI Verde',
      type: 'lci_lca',
      institution: 'Cooperativa Verde',
      investedAmount: 600_000,
      currentAmount: 629_880,
      date: dateAt(-6, 20),
      maturity: dateInMonth(addMonthsToMonth(currentMonth, 18), 20),
      liquidity: 'at_maturity',
    },
    {
      id: INV.reits,
      name: 'Fundos imobiliários (cesta)',
      type: 'reits',
      institution: 'Corretora Horizonte',
      investedAmount: 450_000,
      currentAmount: 437_250,
      date: dateAt(-9, 8),
      liquidity: 'd2',
      goal: 'Renda mensal',
    },
    {
      id: INV.stocks,
      name: 'Carteira de ações',
      type: 'stocks',
      institution: 'Corretora Horizonte',
      investedAmount: 400_000,
      currentAmount: 468_900,
      date: dateAt(-7, 17),
      liquidity: 'd2',
      goal: 'Longo prazo',
    },
  ];

  // ----------------------------------------------------------------------- metas
  const goalContributions: GoalContribution[] = [];
  const addContribution = (goalId: string, amount: number, date: IsoDate, note?: string): void => {
    goalContributions.push({
      id: seedUuid(`gc-${pad(goalContributions.length + 1)}`),
      goalId,
      amount,
      date: clampToToday(date),
      ...(note !== undefined && { note }),
    });
  };

  for (let off = -6; off <= -1; off++) {
    addContribution(
      GOAL.trip,
      rng.int(25_000, 60_000),
      dateInMonth(addMonthsToMonth(currentMonth, off), rng.int(2, 27)),
      'Guardei para a viagem',
    );
  }
  for (let off = -10; off <= -1; off++) {
    addContribution(GOAL.laptop, 40_000, dateInMonth(addMonthsToMonth(currentMonth, off), 5), 'Aporte automático');
  }

  // Prazo = vencimento da ÚLTIMA parcela do financiamento (a mesma agenda usada para gerar as parcelas).
  const carDebt = debts.find((d) => d.id === DEBT.car);
  const carSpec = debtSpecs.find((d) => d.id === DEBT.car);
  const carEnd = carSpec
    ? dateInMonth(addMonthsToMonth(currentMonth, carSpec.startOffset + carSpec.total - 1), carSpec.dueDay)
    : dateInMonth(addMonthsToMonth(currentMonth, 14), 10);
  // Meta vinculada parte do valor do vínculo na criação: as parcelas do carro que venceram antes dela.
  const carCreatedAt = dateInMonth(addMonthsToMonth(currentMonth, -12), 1);
  const carPaidBefore = carSpec
    ? Array.from({ length: carSpec.total }, (_, k) =>
        dateInMonth(addMonthsToMonth(currentMonth, carSpec.startOffset + k), carSpec.dueDay),
      ).filter((due) => due < carCreatedAt).length * carSpec.amount
    : 0;

  const goals: Goal[] = [
    {
      id: GOAL.trip,
      name: 'Viagem para o Nordeste',
      targetAmount: 900_000,
      initialAmount: 50_000,
      deadline: dateInMonth(addMonthsToMonth(currentMonth, 5), 20),
      createdAt: dateInMonth(addMonthsToMonth(currentMonth, -7), 1),
      kind: 'trip',
      icon: 'Plane',
      color: '#A855F7',
      description: 'Duas semanas de praia e passeios.',
      fundingMode: 'manual',
      milestones: [25, 50, 75, 100],
      priority: 1,
      status: 'active',
    },
    {
      id: GOAL.laptop,
      name: 'Entrada do notebook novo',
      targetAmount: 480_000,
      initialAmount: 80_000,
      deadline: dateInMonth(addMonthsToMonth(currentMonth, 1), 28),
      createdAt: dateInMonth(addMonthsToMonth(currentMonth, -10), 1),
      kind: 'purchase',
      icon: 'Laptop',
      color: '#14B8A6',
      description: 'Guardar um pouco todo mês, no automático.',
      fundingMode: 'monthly',
      monthlyContribution: 40_000,
      milestones: [25, 50, 75, 100],
      priority: 3,
      status: 'done',
    },
    {
      id: GOAL.reserve,
      name: 'Reserva de 6 meses',
      targetAmount: 3_600_000,
      initialAmount: 1_800_000, // o que já estava aplicado na reserva quando a meta foi criada
      deadline: dateInMonth(addMonthsToMonth(currentMonth, 16), 28),
      createdAt: dateInMonth(addMonthsToMonth(currentMonth, -8), 1),
      kind: 'reserve',
      icon: 'ShieldCheck',
      color: '#22C55E',
      description: 'Seis meses de despesas essenciais guardados.',
      fundingMode: 'linkedInvestments',
      linkedInvestmentIds: [INV.reserve],
      milestones: [25, 50, 75, 100],
      priority: 2,
      status: 'active',
    },
    {
      id: GOAL.carPayoff,
      name: 'Quitar o financiamento do carro',
      targetAmount: carDebt?.totalAmount ?? 0,
      initialAmount: carPaidBefore,
      deadline: carEnd,
      createdAt: carCreatedAt,
      kind: 'payoff',
      icon: 'Car',
      color: '#EF4444',
      description: 'Cada parcela paga aproxima a meta.',
      fundingMode: 'linkedDebt',
      linkedDebtId: DEBT.car,
      milestones: [25, 50, 75, 100],
      priority: 4,
      status: 'active',
    },
  ];

  // ----------------------------------------------------------------------- contas
  const accounts: Account[] = [
    {
      id: ACC.checking,
      name: 'Conta corrente Aurora',
      type: 'checking',
      institution: 'Banco Aurora',
      initialBalance: 0,
      color: '#FF5722',
      icon: 'Landmark',
      includeInWallet: true,
      archived: false,
    },
    {
      id: ACC.savings,
      name: 'Poupança Aurora',
      type: 'savings',
      institution: 'Banco Aurora',
      initialBalance: 0,
      color: '#38BDF8',
      icon: 'PiggyBank',
      includeInWallet: true,
      archived: false,
    },
    {
      id: ACC.cash,
      name: 'Dinheiro na carteira',
      type: 'cash',
      institution: 'Em espécie',
      initialBalance: 0,
      color: '#22C55E',
      icon: 'Wallet',
      includeInWallet: true,
      archived: false,
    },
  ];

  // Saldo inicial = o que faz o saldo ATUAL bater no alvo; se assim a conta ficaria abaixo do colchão em algum
  // ponto do caminho, vale o colchão e o saldo atual fica ACIMA do alvo (acontece com a conta Dinheiro).
  const ledger = { transactions, transfers, balanceAdjustments, invoicePayments };
  const targets: Record<string, { final: number; cushion: number }> = {
    [ACC.checking]: { final: 584_217, cushion: 30_000 },
    [ACC.savings]: { final: 2_531_400, cushion: 50_000 },
    [ACC.cash]: { final: 31_870, cushion: 5_000 },
  };
  for (const account of accounts) {
    const target = targets[account.id];
    if (!target) continue;
    const events = accountBalanceEvents(account.id, ledger).sort(
      (a, b) => a.date.localeCompare(b.date) || b.delta - a.delta,
    );
    let running = 0;
    let lowest = 0;
    for (const e of events) {
      running += e.delta;
      lowest = Math.min(lowest, running);
    }
    account.initialBalance = Math.max(target.final - running, target.cushion - lowest);
  }

  return {
    accounts,
    cards,
    categories: DEFAULT_CATEGORIES.map((c) => ({ ...c })),
    tags: DEFAULT_TAGS.map((t) => ({ ...t })),
    transactions,
    debts,
    investments,
    goals,
    goalContributions,
    tips: DEFAULT_TIPS.map((t) => ({ ...t, tags: [...t.tags] })),
    settings: {
      theme: 'system',
      monthStartDay: 1,
      reducedMotion: false,
      mascotEnabled: true,
      tipsFrequency: 'normal',
      displayName: 'Alex Exemplo',
    },
    transfers,
    balanceAdjustments,
    invoicePayments,
  };
}
