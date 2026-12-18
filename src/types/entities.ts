/**
 * Entidades do Focus na Grana (PLANEJAMENTO §7.4), no formato do futuro banco.
 *
 * Convenções (docs/CONTRATOS.md):
 * - Dinheiro sempre em CENTAVOS inteiros (`Cents`). Nunca float de reais.
 * - Datas ISO `YYYY-MM-DD` (`IsoDate`); mês de referência `YYYY-MM` (`YearMonth`).
 * - IDs são `string`.
 * - Campos opcionais usam `?: T | undefined` para conviver com `exactOptionalPropertyTypes`
 *   e com os tipos inferidos dos schemas Zod.
 *
 * ACRÉSCIMOS em relação à §7.4 (necessários para cobrir o planejamento):
 * - `Transaction.purchaseId`: liga as parcelas de uma mesma compra parcelada no crédito.
 * - `Transaction.debtId`: liga a parcela mensal a uma `Debt` (financiamento/empréstimo).
 * - `Transaction.invoiceMonth`: mês da fatura de uma compra no crédito, gravado na criação.
 * - `Goal.createdAt`: início da meta, base do "progresso linear esperado" (status da meta).
 * - `Investment.name`: nome de exibição do investimento (a §7.4 só tem tipo + instituição).
 * - `Settings.displayName`: nome do perfil (§4.10 "Perfil").
 * - `Settings.timezone`: fuso horário do usuário (Fase 2).
 * - Entidades `Transfer`, `BalanceAdjustment` e `InvoicePayment` (§4.6.1 e regra de saldo).
 */

export type Id = string;
/** Valor monetário em centavos (inteiro). */
export type Cents = number;
/** Data `YYYY-MM-DD`. */
export type IsoDate = string;
/** Mês de referência `YYYY-MM`. */
export type YearMonth = string;

// ---------------------------------------------------------------- Contas

export type AccountType = 'checking' | 'savings' | 'digital' | 'cash' | 'benefit';

export interface Account {
  id: Id;
  name: string;
  type: AccountType;
  institution: string;
  /** Saldo inicial, em centavos. */
  initialBalance: Cents;
  /** Cor em hex (dado do usuário, não token de UI). */
  color: string;
  /** Nome de ícone Lucide (ex.: "Landmark"). */
  icon: string;
  includeInWallet: boolean;
  archived: boolean;
}

// --------------------------------------------------------------- Cartões

export type CardBrand = 'visa' | 'mastercard' | 'elo' | 'amex' | 'hipercard' | 'other';
export type CardTexture =
  | 'focus-orange'
  | 'black'
  | 'brushed-metal'
  | 'carbon'
  | 'holographic'
  | 'gradient-ocean'
  | 'gradient-sunset'
  | 'gradient-forest'
  | 'gradient-violet';

/** Regra de fechamento/vencimento do cartão, valendo da fatura `fromInvoiceMonth` em diante. */
export interface CardRule {
  fromInvoiceMonth: YearMonth;
  closingDay: number;
  dueDay: number;
}

/** Cartão de crédito. Guarda SÓ os 4 últimos dígitos (nunca número completo, CVV ou validade). */
export interface Card {
  id: Id;
  nickname: string;
  bank: string;
  brand: CardBrand;
  last4: string;
  /** Limite total, em centavos. */
  limit: Cents;
  /** Dia do fechamento da fatura (1–31). */
  closingDay: number;
  /** Dia do vencimento da fatura (1–31). */
  dueDay: number;
  /**
   * Histórico de regras (ordem cronológica). Mudar fechamento/vencimento vale a partir do próximo ciclo: faturas
   * anteriores mantêm a regra de então. `closingDay`/`dueDay` acima são sempre a regra mais recente.
   * Ausente = sempre valeu `closingDay`/`dueDay`.
   */
  rules?: CardRule[] | undefined;
  texture: CardTexture;
}

// ------------------------------------------------- Categorias e etiquetas

export type CategoryKind = 'income' | 'expense' | 'investment';

export interface Category {
  id: Id;
  name: string;
  color: string;
  /** Nome de ícone Lucide. */
  icon: string;
  kind: CategoryKind;
  description: string;
  order: number;
  archived: boolean;
}

export interface Tag {
  id: Id;
  name: string;
  color: string;
  categoryId?: Id | undefined;
}

// ------------------------------------------------------------ Lançamentos

export type TransactionKind = 'income' | 'fixed' | 'variable';
export type PaymentMethod = 'debit' | 'pix' | 'cash' | 'credit';
export type TransactionStatus = 'paid' | 'pending' | 'overdue';

export interface Installment {
  /** Número da parcela (1-based). */
  n: number;
  total: number;
}

export interface Recurrence {
  frequency: 'monthly' | 'yearly';
  endDate?: IsoDate | undefined;
}

/**
 * Lançamento. `amount` é sempre positivo; o sentido (entrada/saída) vem de `kind`.
 * No crédito, UMA transação por parcela (mesmo `purchaseId`, mesma `date` da compra).
 * Compra no crédito não sai da conta: `accountId` fica vazio e o dinheiro sai quando a fatura é paga.
 */
export interface Transaction {
  id: Id;
  kind: TransactionKind;
  amount: Cents;
  date: IsoDate;
  description: string;
  categoryId: Id;
  tagIds: Id[];
  paymentMethod: PaymentMethod;
  accountId?: Id | undefined;
  cardId?: Id | undefined;
  installment?: Installment | undefined;
  recurrence?: Recurrence | undefined;
  status: TransactionStatus;
  /** Acréscimo: agrupa as parcelas de uma mesma compra parcelada. */
  purchaseId?: Id | undefined;
  /** Acréscimo: parcela mensal de uma dívida. */
  debtId?: Id | undefined;
  /**
   * Acréscimo: mês (de fechamento) da fatura em que este lançamento de crédito cai. Gravado na criação
   * (já considerando o número da parcela): mudar o dia de fechamento do cartão depois não reclassifica
   * lançamentos antigos. Sem ele (dado antigo), a lib calcula pela regra atual do cartão.
   */
  invoiceMonth?: YearMonth | undefined;
}

// ------------------------------------------------------------------ Dívidas

export type DebtType = 'recurring' | 'installment' | 'loan';

export interface Debt {
  id: Id;
  name: string;
  type: DebtType;
  /** Soma de todas as parcelas (installmentsTotal × installmentAmount), em centavos. */
  totalAmount: Cents;
  installmentAmount: Cents;
  installmentsTotal: number;
  installmentsPaid: number;
  /** Juros ao mês, em % (ex.: 1.49). */
  interestRate?: number | undefined;
  dueDay: number;
  categoryId: Id;
}

// ----------------------------------------------------------- Investimentos

export type InvestmentType =
  'emergency_reserve' | 'cdb' | 'treasury' | 'lci_lca' | 'stocks' | 'reits' | 'crypto' | 'pension' | 'other';

export type Liquidity = 'daily' | 'd1' | 'd2' | 'd30' | 'at_maturity';

/** Indexador da rentabilidade automática (N8N, Etapa 7d). */
export type YieldIndex = 'cdi' | 'selic';

export interface Investment {
  id: Id;
  /** Acréscimo: nome de exibição. */
  name: string;
  type: InvestmentType;
  institution: string;
  investedAmount: Cents;
  currentAmount: Cents;
  date: IsoDate;
  maturity?: IsoDate | undefined;
  liquidity: Liquidity;
  goal?: string | undefined;
  /** Fase 2: indexador que o N8N usa para atualizar `currentAmount` (ausente = atualização manual). */
  yieldIndex?: YieldIndex | undefined;
  /** Fase 2: % do indexador (100 = 100% do CDI). Sempre junto com `yieldIndex`. */
  yieldRate?: number | undefined;
}

// -------------------------------------------------------------------- Metas

export type GoalKind = 'reserve' | 'trip' | 'purchase' | 'payoff' | 'investment' | 'custom';
export type GoalFundingMode = 'manual' | 'monthly' | 'linkedInvestments' | 'linkedDebt';
export type GoalStatus = 'active' | 'paused' | 'done' | 'archived';

export interface Goal {
  id: Id;
  name: string;
  targetAmount: Cents;
  initialAmount: Cents;
  deadline: IsoDate;
  /** Acréscimo: data de criação (início do ritmo linear esperado). */
  createdAt: IsoDate;
  kind: GoalKind;
  icon: string;
  color: string;
  cover?: string | undefined;
  description: string;
  fundingMode: GoalFundingMode;
  monthlyContribution?: Cents | undefined;
  linkedInvestmentIds?: Id[] | undefined;
  linkedDebtId?: Id | undefined;
  /** Percentuais (ex.: [25, 50, 75, 100]). */
  milestones: number[];
  /** 1 = mais prioritária. */
  priority: number;
  status: GoalStatus;
}

export interface GoalContribution {
  id: Id;
  goalId: Id;
  amount: Cents;
  date: IsoDate;
  note?: string | undefined;
}

// --------------------------------------------------------- Dicas e ajustes

/** Estados do Fox (PLANEJAMENTO §5.2). */
export type MascotState =
  | 'idle'
  | 'wave'
  | 'happy'
  | 'celebrate'
  | 'proud'
  | 'thinking'
  | 'pointing'
  | 'worried'
  | 'alert'
  | 'sad'
  | 'sleeping'
  | 'counting'
  | 'investing'
  | 'searching'
  | 'avatar';

export interface Tip {
  id: Id;
  title: string;
  body: string;
  tags: string[];
  triggerStatus?: MascotState | undefined;
}

export type ThemePreference = 'dark' | 'light' | 'system';
export type TipsFrequency = 'low' | 'normal' | 'high';

export interface Settings {
  theme: ThemePreference;
  /** Dia de início do mês financeiro (1–28). */
  monthStartDay: number;
  /** Fuso IANA de "hoje" e de "atrasado" (ex.: "America/Sao_Paulo"). Acréscimo da Fase 2. */
  timezone: string;
  reducedMotion: boolean;
  mascotEnabled: boolean;
  tipsFrequency: TipsFrequency;
  /** Acréscimo: nome do perfil. */
  displayName: string;
}

// --------------------------------------------- Movimentos da carteira (acréscimos)

/** Transferência entre contas (não é receita nem despesa). */
export interface Transfer {
  id: Id;
  fromAccountId: Id;
  toAccountId: Id;
  amount: Cents;
  date: IsoDate;
  note?: string | undefined;
}

/** Ajuste manual de saldo ("conferi o app do banco"). `amount` tem SINAL (+ aumenta, − reduz). */
export interface BalanceAdjustment {
  id: Id;
  accountId: Id;
  amount: Cents;
  date: IsoDate;
  note?: string | undefined;
}

/** Pagamento de uma fatura: é aqui que o dinheiro do crédito sai da conta. */
export interface InvoicePayment {
  id: Id;
  cardId: Id;
  accountId: Id;
  invoiceMonth: YearMonth;
  amount: Cents;
  date: IsoDate;
}

// ---------------------------------------------------------------- Agregado

/** Tudo que o app persiste. É o que a implementação mock guarda no navegador. */
export interface AppData {
  accounts: Account[];
  cards: Card[];
  categories: Category[];
  tags: Tag[];
  transactions: Transaction[];
  debts: Debt[];
  investments: Investment[];
  goals: Goal[];
  goalContributions: GoalContribution[];
  tips: Tip[];
  settings: Settings;
  transfers: Transfer[];
  balanceAdjustments: BalanceAdjustment[];
  invoicePayments: InvoicePayment[];
}
