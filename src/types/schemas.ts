/**
 * Schemas Zod das entradas (criar/editar) de cada entidade, com mensagens em português.
 *
 * Regras de desenho:
 * - Nenhum `.default()`: campos com valor padrão são `.optional()` e o serviço aplica o padrão.
 *   Assim `xUpdateSchema = base.partial()` nunca "reseta" campos que o usuário não enviou.
 * - Dinheiro em centavos inteiros.
 * - Regras que cruzam campos (crédito exige cartão etc.) ficam em `superRefine` do schema de criação.
 *   Na edição, o serviço mescla o patch com o registro atual e revalida com o schema de criação.
 */
import { z } from 'zod';

import { DEFAULT_TIME_ZONE } from '@/lib/dates';

import { isIsoDate, isYearMonth } from '@/lib/dates';

// ------------------------------------------------------------- primitivos

const idSchema = z.string().min(1, { error: 'Identificador obrigatório.' });
const cents = z.int({ error: 'Informe o valor em centavos (número inteiro).' });
const nonNegativeCents = cents.min(0, { error: 'O valor não pode ser negativo.' });
const positiveCents = cents.positive({ error: 'O valor deve ser maior que zero.' });
const isoDateSchema = z.string().refine(isIsoDate, { error: 'Data inválida (use AAAA-MM-DD).' });
export const yearMonthSchema = z.string().refine(isYearMonth, { error: 'Mês inválido (use AAAA-MM).' });
const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/, { error: 'Cor inválida (use #RRGGBB).' });
const iconName = z.string().min(1, { error: 'Escolha um ícone.' }).max(60);
const dayOfMonth = z.int().min(1, { error: 'Dia entre 1 e 31.' }).max(31, { error: 'Dia entre 1 e 31.' });
const shortText = (label: string, max = 60) =>
  z
    .string()
    .trim()
    .min(1, { error: `Informe ${label}.` })
    .max(max, { error: `Máximo de ${max} caracteres.` });
const optionalText = (max = 500) =>
  z
    .string()
    .trim()
    .max(max, { error: `Máximo de ${max} caracteres.` });

// ----------------------------------------------------------- enums de domínio

export const accountTypeSchema = z.enum(['checking', 'savings', 'digital', 'cash', 'benefit']);
export const cardBrandSchema = z.enum(['visa', 'mastercard', 'elo', 'amex', 'hipercard', 'other']);
export const cardTextureSchema = z.enum([
  'focus-orange',
  'black',
  'brushed-metal',
  'carbon',
  'holographic',
  'gradient-ocean',
  'gradient-sunset',
  'gradient-forest',
  'gradient-violet',
]);
export const categoryKindSchema = z.enum(['income', 'expense', 'investment']);
export const transactionKindSchema = z.enum(['income', 'fixed', 'variable']);
export const paymentMethodSchema = z.enum(['debit', 'pix', 'cash', 'credit']);
export const transactionStatusSchema = z.enum(['paid', 'pending', 'overdue']);
export const debtTypeSchema = z.enum(['recurring', 'installment', 'loan']);
export const investmentTypeSchema = z.enum([
  'emergency_reserve',
  'cdb',
  'treasury',
  'lci_lca',
  'stocks',
  'reits',
  'crypto',
  'pension',
  'other',
]);
export const liquiditySchema = z.enum(['daily', 'd1', 'd2', 'd30', 'at_maturity']);
export const yieldIndexSchema = z.enum(['cdi', 'selic']);
export const goalKindSchema = z.enum(['reserve', 'trip', 'purchase', 'payoff', 'investment', 'custom']);
export const goalFundingModeSchema = z.enum(['manual', 'monthly', 'linkedInvestments', 'linkedDebt']);
export const goalStatusSchema = z.enum(['active', 'paused', 'done', 'archived']);
export const themePreferenceSchema = z.enum(['dark', 'light', 'system']);
/** Fusos do Brasil oferecidos nas Configurações (padrão: Brasília). */
export const TIME_ZONES = [
  'America/Sao_Paulo',
  'America/Noronha',
  'America/Manaus',
  'America/Cuiaba',
  'America/Rio_Branco',
] as const;
export const timeZoneSchema = z.enum(TIME_ZONES, { error: 'Escolha um fuso da lista.' });
export const tipsFrequencySchema = z.enum(['low', 'normal', 'high']);
export const mascotStateSchema = z.enum([
  'idle',
  'wave',
  'happy',
  'celebrate',
  'proud',
  'thinking',
  'pointing',
  'worried',
  'alert',
  'sad',
  'sleeping',
  'counting',
  'investing',
  'searching',
  'avatar',
]);

// ----------------------------------------------------------------- Account

/** Padrões aplicados pelo serviço: initialBalance 0, includeInWallet true, archived false. */
export const accountBaseSchema = z.object({
  name: shortText('o nome da conta'),
  type: accountTypeSchema,
  institution: optionalText(60).optional(),
  initialBalance: cents.optional(),
  color: hexColor,
  icon: iconName,
  includeInWallet: z.boolean().optional(),
  archived: z.boolean().optional(),
});
export const accountInputSchema = accountBaseSchema;
export const accountUpdateSchema = accountBaseSchema.partial();
export type AccountInput = z.input<typeof accountInputSchema>;
export type AccountUpdate = z.input<typeof accountUpdateSchema>;

// -------------------------------------------------------------------- Card

export const cardBaseSchema = z.object({
  nickname: shortText('o apelido do cartão', 40),
  bank: shortText('o banco', 60),
  brand: cardBrandSchema,
  last4: z.string().regex(/^\d{4}$/, { error: 'Informe apenas os 4 últimos dígitos.' }),
  limit: positiveCents,
  closingDay: dayOfMonth,
  dueDay: dayOfMonth,
  texture: cardTextureSchema,
});
export const cardInputSchema = cardBaseSchema;
export const cardUpdateSchema = cardBaseSchema.partial();
export type CardInput = z.input<typeof cardInputSchema>;
export type CardUpdate = z.input<typeof cardUpdateSchema>;

// ---------------------------------------------------------------- Category

/** Padrões: description '', order = última posição, archived false. */
export const categoryBaseSchema = z.object({
  name: shortText('o nome da categoria', 40),
  color: hexColor,
  icon: iconName,
  kind: categoryKindSchema,
  description: optionalText(200).optional(),
  order: z.int().min(0).optional(),
  archived: z.boolean().optional(),
});
export const categoryInputSchema = categoryBaseSchema;
export const categoryUpdateSchema = categoryBaseSchema.partial();
export type CategoryInput = z.input<typeof categoryInputSchema>;
export type CategoryUpdate = z.input<typeof categoryUpdateSchema>;

// --------------------------------------------------------------------- Tag

export const tagBaseSchema = z.object({
  name: shortText('o nome da tag', 30),
  color: hexColor,
  categoryId: idSchema.optional(),
});
export const tagInputSchema = tagBaseSchema;
export const tagUpdateSchema = tagBaseSchema.partial();
export type TagInput = z.input<typeof tagInputSchema>;
export type TagUpdate = z.input<typeof tagUpdateSchema>;

// -------------------------------------------------------------- Transaction

export const recurrenceSchema = z.object({
  frequency: z.enum(['monthly', 'yearly']),
  endDate: isoDateSchema.optional(),
});

/**
 * `installments` (só criação, só crédito) = quantidade de parcelas; o serviço gera uma Transaction por parcela.
 * Padrões: tagIds [], status (pago se for débito/pix/dinheiro com data até hoje; senão pendente).
 */
export const transactionBaseSchema = z.object({
  kind: transactionKindSchema,
  amount: positiveCents,
  date: isoDateSchema,
  description: shortText('a descrição', 120),
  categoryId: idSchema,
  tagIds: z.array(idSchema).optional(),
  paymentMethod: paymentMethodSchema,
  accountId: idSchema.optional(),
  cardId: idSchema.optional(),
  installments: z.int().min(1).max(48, { error: 'Máximo de 48 parcelas.' }).optional(),
  recurrence: recurrenceSchema.optional(),
  status: transactionStatusSchema.optional(),
  debtId: idSchema.optional(),
});

interface TransactionRuleFields {
  kind: 'income' | 'fixed' | 'variable';
  paymentMethod: 'debit' | 'pix' | 'cash' | 'credit';
  accountId?: string | undefined;
  cardId?: string | undefined;
  installments?: number | undefined;
  amount?: number | undefined;
  status?: 'paid' | 'pending' | 'overdue' | undefined;
}

/** Regras que cruzam campos. Exportada para o serviço revalidar a edição. */
export function checkTransactionRules(t: TransactionRuleFields, ctx: z.RefinementCtx): void {
  if (t.installments !== undefined && t.amount !== undefined && t.amount < t.installments) {
    ctx.addIssue({
      code: 'custom',
      path: ['amount'],
      message: 'O valor é pequeno demais: cada parcela precisa ter ao menos R$ 0,01.',
    });
  }
  if (t.paymentMethod === 'credit') {
    if (t.kind === 'income') {
      ctx.addIssue({ code: 'custom', path: ['paymentMethod'], message: 'Receita não pode ser no crédito.' });
    }
    if (!t.cardId) {
      ctx.addIssue({ code: 'custom', path: ['cardId'], message: 'Escolha o cartão.' });
    }
    if (t.accountId) {
      ctx.addIssue({
        code: 'custom',
        path: ['accountId'],
        message: 'Compra no crédito não sai de uma conta; ela sai quando a fatura é paga.',
      });
    }
    return;
  }
  if (t.cardId) {
    ctx.addIssue({ code: 'custom', path: ['cardId'], message: 'Só compras no crédito usam cartão.' });
  }
  if (t.installments !== undefined && t.installments > 1) {
    ctx.addIssue({ code: 'custom', path: ['installments'], message: 'Parcelamento só vale para o crédito.' });
  }
  if (t.status === 'paid' && !t.accountId) {
    ctx.addIssue({ code: 'custom', path: ['accountId'], message: 'Informe a conta.' });
  }
}

export const transactionInputSchema = transactionBaseSchema.superRefine(checkTransactionRules);
/** No patch, `accountId: null` tira a conta (ex.: "Escolho quando pagar"); ausente = não mexe. */
export const transactionUpdateSchema = transactionBaseSchema
  .omit({ installments: true })
  .partial()
  .extend({ accountId: idSchema.nullable().optional() });
export type TransactionInput = z.input<typeof transactionInputSchema>;
export type TransactionUpdate = z.input<typeof transactionUpdateSchema>;

// -------------------------------------------------------------------- Debt

/** `totalAmount` é calculado (parcelas × valor) se não vier. Padrão de installmentsPaid: 0. */
export const debtBaseSchema = z.object({
  name: shortText('o nome da dívida', 60),
  type: debtTypeSchema,
  totalAmount: nonNegativeCents.optional(),
  installmentAmount: positiveCents,
  installmentsTotal: z.int().min(0).max(480),
  installmentsPaid: z.int().min(0).optional(),
  interestRate: z.number().min(0).max(100).optional(),
  dueDay: dayOfMonth,
  categoryId: idSchema,
});
export const debtInputSchema = debtBaseSchema.superRefine((d, ctx) => {
  if (d.type !== 'recurring' && d.installmentsTotal < 1) {
    ctx.addIssue({ code: 'custom', path: ['installmentsTotal'], message: 'Informe o total de parcelas.' });
  }
  // Recorrente não tem número finito de parcelas: o contador de pagas só cresce.
  if (d.type !== 'recurring' && (d.installmentsPaid ?? 0) > d.installmentsTotal) {
    ctx.addIssue({
      code: 'custom',
      path: ['installmentsPaid'],
      message: 'Parcelas pagas não podem passar do total.',
    });
  }
});
export const debtUpdateSchema = debtBaseSchema.partial();
export type DebtInput = z.input<typeof debtInputSchema>;
export type DebtUpdate = z.input<typeof debtUpdateSchema>;

// -------------------------------------------------------------- Investment

const yieldRateSchema = z
  .number()
  .gt(0, { error: 'O percentual deve ser maior que zero.' })
  .max(1000, { error: 'Máximo de 1000%.' });

export const investmentBaseSchema = z.object({
  name: shortText('o nome do investimento', 60),
  type: investmentTypeSchema,
  institution: shortText('a instituição', 60),
  investedAmount: nonNegativeCents,
  currentAmount: nonNegativeCents,
  date: isoDateSchema,
  maturity: isoDateSchema.optional(),
  liquidity: liquiditySchema,
  goal: optionalText(120).optional(),
  yieldIndex: yieldIndexSchema.optional(),
  yieldRate: yieldRateSchema.optional(),
});
/** Indexador e percentual andam juntos (os dois ou nenhum), como no banco. */
export function checkYield(i: { yieldIndex?: unknown; yieldRate?: unknown }, ctx: z.RefinementCtx): void {
  if (i.yieldIndex !== undefined && i.yieldRate === undefined) {
    ctx.addIssue({ code: 'custom', path: ['yieldRate'], message: 'Informe o percentual do indexador.' });
  }
  if (i.yieldRate !== undefined && i.yieldIndex === undefined) {
    ctx.addIssue({ code: 'custom', path: ['yieldIndex'], message: 'Escolha o indexador.' });
  }
}
export const investmentInputSchema = investmentBaseSchema.superRefine(checkYield);
export const investmentUpdateSchema = investmentBaseSchema.partial();
export type InvestmentInput = z.input<typeof investmentInputSchema>;
export type InvestmentUpdate = z.input<typeof investmentUpdateSchema>;

// -------------------------------------------------------------------- Goal

const milestoneSchema = z.int().min(1).max(100);

/**
 * Padrões: initialAmount 0, createdAt hoje, description '', milestones [25,50,75,100],
 * priority = última posição, status 'active'. Para `linkedDebt` o alvo é recalculado a partir da dívida.
 */
export const goalBaseSchema = z.object({
  name: shortText('o nome da meta', 60),
  targetAmount: nonNegativeCents,
  initialAmount: nonNegativeCents.optional(),
  deadline: isoDateSchema,
  createdAt: isoDateSchema.optional(),
  kind: goalKindSchema,
  icon: iconName,
  color: hexColor,
  cover: z.string().max(300).optional(),
  description: optionalText(300).optional(),
  fundingMode: goalFundingModeSchema,
  monthlyContribution: positiveCents.optional(),
  linkedInvestmentIds: z.array(idSchema).optional(),
  linkedDebtId: idSchema.optional(),
  milestones: z.array(milestoneSchema).optional(),
  priority: z.int().min(1).optional(),
  status: goalStatusSchema.optional(),
});

interface GoalRuleFields {
  fundingMode: 'manual' | 'monthly' | 'linkedInvestments' | 'linkedDebt';
  targetAmount: number;
  monthlyContribution?: number | undefined;
  linkedInvestmentIds?: string[] | undefined;
  linkedDebtId?: string | undefined;
}

/** Regras que cruzam campos da meta. Exportada para o serviço revalidar a edição. */
export function checkGoalRules(g: GoalRuleFields, ctx: z.RefinementCtx): void {
  if (g.fundingMode !== 'linkedDebt' && g.targetAmount <= 0) {
    ctx.addIssue({ code: 'custom', path: ['targetAmount'], message: 'O valor-alvo deve ser maior que zero.' });
  }
  if (g.fundingMode === 'monthly' && !g.monthlyContribution) {
    ctx.addIssue({ code: 'custom', path: ['monthlyContribution'], message: 'Informe o aporte mensal.' });
  }
  if (g.fundingMode === 'linkedInvestments' && (g.linkedInvestmentIds?.length ?? 0) === 0) {
    ctx.addIssue({ code: 'custom', path: ['linkedInvestmentIds'], message: 'Vincule ao menos um investimento.' });
  }
  if (g.fundingMode === 'linkedDebt' && !g.linkedDebtId) {
    ctx.addIssue({ code: 'custom', path: ['linkedDebtId'], message: 'Escolha a dívida.' });
  }
}

export const goalInputSchema = goalBaseSchema.superRefine(checkGoalRules);
export const goalUpdateSchema = goalBaseSchema.partial();
export type GoalInput = z.input<typeof goalInputSchema>;
export type GoalUpdate = z.input<typeof goalUpdateSchema>;

// -------------------------------------------------------- GoalContribution

export const goalContributionInputSchema = z.object({
  goalId: idSchema,
  amount: positiveCents,
  date: isoDateSchema.optional(),
  note: optionalText(200).optional(),
});
export type GoalContributionInput = z.input<typeof goalContributionInputSchema>;

// --------------------------------------------------------------------- Tip

export const tipInputSchema = z.object({
  title: shortText('o título', 80),
  body: shortText('o texto', 600),
  tags: z.array(z.string().min(1)),
  triggerStatus: mascotStateSchema.optional(),
});
export type TipInput = z.input<typeof tipInputSchema>;

// ---------------------------------------------------------------- Settings

export const settingsUpdateSchema = z
  .object({
    theme: themePreferenceSchema,
    monthStartDay: z.int().min(1).max(28, { error: 'Dia entre 1 e 28.' }),
    timezone: timeZoneSchema,
    reducedMotion: z.boolean(),
    mascotEnabled: z.boolean(),
    tipsFrequency: tipsFrequencySchema,
    displayName: shortText('o nome', 40),
  })
  .partial();
export type SettingsUpdate = z.input<typeof settingsUpdateSchema>;

// -------------------------------------------------- Movimentos da carteira

export const transferInputSchema = z
  .object({
    fromAccountId: idSchema,
    toAccountId: idSchema,
    amount: positiveCents,
    date: isoDateSchema.optional(),
    note: optionalText(200).optional(),
  })
  .refine((t) => t.fromAccountId !== t.toAccountId, {
    error: 'Escolha contas diferentes.',
    path: ['toAccountId'],
  });
export type TransferInput = z.input<typeof transferInputSchema>;

/** "Conferi o app do banco e está R$ X": informa o saldo REAL; o serviço calcula a diferença com sinal. */
export const balanceAdjustInputSchema = z.object({
  accountId: idSchema,
  actualBalance: cents,
  date: isoDateSchema.optional(),
  note: optionalText(200).optional(),
});
export type BalanceAdjustInput = z.input<typeof balanceAdjustInputSchema>;

export const payInvoiceInputSchema = z.object({
  cardId: idSchema,
  invoiceMonth: yearMonthSchema,
  accountId: idSchema,
  date: isoDateSchema.optional(),
  /** Total que a pessoa viu e confirmou; se o da fatura mudou, o pagamento é recusado. */
  expectedAmount: nonNegativeCents.optional(),
});
export type PayInvoiceInput = z.input<typeof payInvoiceInputSchema>;

export const markPaidInputSchema = z.object({
  accountId: idSchema.optional(),
});
export type MarkPaidInput = z.input<typeof markPaidInputSchema>;

export const payInstallmentInputSchema = z.object({
  debtId: idSchema,
  accountId: idSchema,
});
export type PayInstallmentInput = z.input<typeof payInstallmentInputSchema>;

// ------------------------------------------------- Estado persistido (AppData)

/**
 * Schemas das ENTIDADES completas (com `id` e campos derivados), usados para validar o que vem do
 * armazenamento antes de aceitá-lo como `AppData`. Mais frouxos que os schemas de entrada de propósito:
 * conferem formato e tipos, não regras de texto (tamanho de nome etc.).
 */
const anyText = z.string();
const entityIdList = z.array(idSchema);

const accountEntitySchema = z.object({
  id: idSchema,
  name: anyText,
  type: accountTypeSchema,
  institution: anyText,
  initialBalance: cents,
  color: hexColor,
  icon: anyText,
  includeInWallet: z.boolean(),
  archived: z.boolean(),
});

const cardEntitySchema = z.object({
  id: idSchema,
  nickname: anyText,
  bank: anyText,
  brand: cardBrandSchema,
  last4: z.string().regex(/^\d{4}$/),
  limit: positiveCents,
  closingDay: dayOfMonth,
  dueDay: dayOfMonth,
  rules: z
    .array(z.object({ fromInvoiceMonth: yearMonthSchema, closingDay: dayOfMonth, dueDay: dayOfMonth }))
    .optional(),
  texture: cardTextureSchema,
});

const categoryEntitySchema = z.object({
  id: idSchema,
  name: anyText,
  color: hexColor,
  icon: anyText,
  kind: categoryKindSchema,
  description: anyText,
  order: z.int(),
  archived: z.boolean(),
});

const tagEntitySchema = z.object({ id: idSchema, name: anyText, color: hexColor, categoryId: idSchema.optional() });

const transactionEntitySchema = z.object({
  id: idSchema,
  kind: transactionKindSchema,
  amount: positiveCents,
  date: isoDateSchema,
  description: anyText,
  categoryId: idSchema,
  tagIds: entityIdList,
  paymentMethod: paymentMethodSchema,
  accountId: idSchema.optional(),
  cardId: idSchema.optional(),
  installment: z.object({ n: z.int().min(1), total: z.int().min(1) }).optional(),
  recurrence: recurrenceSchema.optional(),
  status: transactionStatusSchema,
  purchaseId: idSchema.optional(),
  debtId: idSchema.optional(),
  invoiceMonth: yearMonthSchema.optional(),
});

const debtEntitySchema = z.object({
  id: idSchema,
  name: anyText,
  type: debtTypeSchema,
  totalAmount: nonNegativeCents,
  installmentAmount: positiveCents,
  installmentsTotal: z.int().min(0),
  installmentsPaid: z.int().min(0),
  interestRate: z.number().optional(),
  dueDay: dayOfMonth,
  categoryId: idSchema,
});

const investmentEntitySchema = z.object({
  id: idSchema,
  name: anyText,
  type: investmentTypeSchema,
  institution: anyText,
  investedAmount: nonNegativeCents,
  currentAmount: nonNegativeCents,
  date: isoDateSchema,
  maturity: isoDateSchema.optional(),
  liquidity: liquiditySchema,
  goal: anyText.optional(),
  yieldIndex: yieldIndexSchema.optional(),
  yieldRate: yieldRateSchema.optional(),
});

const goalEntitySchema = z.object({
  id: idSchema,
  name: anyText,
  targetAmount: nonNegativeCents,
  initialAmount: nonNegativeCents,
  deadline: isoDateSchema,
  createdAt: isoDateSchema,
  kind: goalKindSchema,
  icon: anyText,
  color: hexColor,
  cover: anyText.optional(),
  description: anyText,
  fundingMode: goalFundingModeSchema,
  monthlyContribution: positiveCents.optional(),
  linkedInvestmentIds: entityIdList.optional(),
  linkedDebtId: idSchema.optional(),
  milestones: z.array(milestoneSchema),
  priority: z.int().min(1),
  status: goalStatusSchema,
});

const goalContributionEntitySchema = z.object({
  id: idSchema,
  goalId: idSchema,
  amount: positiveCents,
  date: isoDateSchema,
  note: anyText.optional(),
});

const tipEntitySchema = z.object({
  id: idSchema,
  title: anyText,
  body: anyText,
  tags: z.array(anyText),
  triggerStatus: mascotStateSchema.optional(),
});

const settingsEntitySchema = z.object({
  theme: themePreferenceSchema,
  monthStartDay: z.int().min(1).max(28),
  // Único `.default()` do arquivo, e só no schema do que já está salvo (não nas entradas): dados e backups de antes da
  // Fase 2 não têm o campo e ganham o fuso padrão ao carregar, sem precisar subir a versão do armazenamento.
  timezone: timeZoneSchema.default(DEFAULT_TIME_ZONE),
  reducedMotion: z.boolean(),
  mascotEnabled: z.boolean(),
  tipsFrequency: tipsFrequencySchema,
  displayName: anyText,
});

const transferEntitySchema = z.object({
  id: idSchema,
  fromAccountId: idSchema,
  toAccountId: idSchema,
  amount: positiveCents,
  date: isoDateSchema,
  note: anyText.optional(),
});

const balanceAdjustmentEntitySchema = z.object({
  id: idSchema,
  accountId: idSchema,
  amount: cents,
  date: isoDateSchema,
  note: anyText.optional(),
});

const invoicePaymentEntitySchema = z.object({
  id: idSchema,
  cardId: idSchema,
  accountId: idSchema,
  invoiceMonth: yearMonthSchema,
  amount: positiveCents,
  date: isoDateSchema,
});

/** Tudo que o app persiste: valida o estado inteiro antes de aceitá-lo. */
export const appDataSchema = z.object({
  accounts: z.array(accountEntitySchema),
  cards: z.array(cardEntitySchema),
  categories: z.array(categoryEntitySchema),
  tags: z.array(tagEntitySchema),
  transactions: z.array(transactionEntitySchema),
  debts: z.array(debtEntitySchema),
  investments: z.array(investmentEntitySchema),
  goals: z.array(goalEntitySchema),
  goalContributions: z.array(goalContributionEntitySchema),
  tips: z.array(tipEntitySchema),
  settings: settingsEntitySchema,
  transfers: z.array(transferEntitySchema),
  balanceAdjustments: z.array(balanceAdjustmentEntitySchema),
  invoicePayments: z.array(invoicePaymentEntitySchema),
});
