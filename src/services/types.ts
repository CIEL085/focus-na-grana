/**
 * Contrato da camada de dados (PLANEJAMENTO §7.3).
 *
 * Os componentes só falam com estas interfaces (via hooks em `src/services/queries`).
 * Na Fase 1 quem implementa é `src/services/mock`; na Fase 2, uma implementação Supabase/N8N
 * com a mesma forma. Tudo é assíncrono e os erros são `ServiceError` (ver `errors.ts`).
 *
 * Convenções: dinheiro em centavos, datas ISO, "arquivar" em vez de excluir onde o planejamento pede.
 * Os objetos devolvidos são somente leitura: nunca altere um resultado, use as operações do serviço.
 */
import type { GoalPace } from '@/lib/goals';
import type { InvoiceStatus } from '@/lib/invoices';
import type { LeftoverStatus, MonthSummary, NetWorth } from '@/lib/balances';
import type { ProjectionResult, ProjectionScenario, UpcomingBill } from '@/lib/projection';
import type {
  ConfirmImportInput,
  FoxMessage,
  ImportJob,
  ImportResult,
  ImportRow,
  ImportRowPatch,
  NotificationSettings,
  NotificationSettingsUpdate,
} from '@/types/automations';
import type {
  Account,
  AppData,
  BalanceAdjustment,
  Card,
  Category,
  Cents,
  Debt,
  Goal,
  GoalContribution,
  Investment,
  InvoicePayment,
  IsoDate,
  MascotState,
  PaymentMethod,
  Settings,
  Tag,
  Tip,
  Transaction,
  TransactionKind,
  TransactionStatus,
  Transfer,
  YearMonth,
  YieldIndex,
} from '@/types/entities';
import type {
  AccountInput,
  AccountUpdate,
  BalanceAdjustInput,
  CardInput,
  CardUpdate,
  CategoryInput,
  CategoryUpdate,
  DebtInput,
  DebtUpdate,
  GoalContributionInput,
  GoalInput,
  GoalUpdate,
  InvestmentInput,
  InvestmentUpdate,
  MarkPaidInput,
  PayInstallmentInput,
  PayInvoiceInput,
  SettingsUpdate,
  TagInput,
  TagUpdate,
  TransactionInput,
  TransactionUpdate,
  TransferInput,
} from '@/types/schemas';

// ---------------------------------------------------------------- carteira

export interface AccountWithBalance extends Account {
  /** Saldo atual em centavos (inicial + entradas − saídas pagas). */
  balance: Cents;
}

export interface Wallet {
  /** Soma dos saldos das contas que entram na carteira. */
  total: Cents;
  accounts: AccountWithBalance[];
}

export interface ListOptions {
  includeArchived?: boolean | undefined;
}

export interface AccountsService {
  list(options?: ListOptions): Promise<Account[]>;
  listWithBalances(options?: ListOptions): Promise<AccountWithBalance[]>;
  getWallet(): Promise<Wallet>;
  get(id: string): Promise<Account>;
  create(input: AccountInput): Promise<Account>;
  update(id: string, patch: AccountUpdate): Promise<Account>;
  /** Arquiva em vez de excluir (o histórico continua válido). */
  archive(id: string): Promise<Account>;
  unarchive(id: string): Promise<Account>;
  /** "Conferi o app do banco e está R$ X": informa o saldo real e o serviço registra a diferença com sinal. */
  adjustBalance(input: BalanceAdjustInput): Promise<BalanceAdjustment>;
  transfer(input: TransferInput): Promise<Transfer>;
  listTransfers(accountId?: string): Promise<Transfer[]>;
  listAdjustments(accountId?: string): Promise<BalanceAdjustment[]>;
}

// ----------------------------------------------------------------- cartões

export interface Invoice {
  cardId: string;
  /** Mês do fechamento (`YYYY-MM`). */
  month: YearMonth;
  closingDate: IsoDate;
  dueDate: IsoDate;
  status: InvoiceStatus;
  total: Cents;
  /** Compras e parcelas do ciclo, da mais recente para a mais antiga. */
  transactions: Transaction[];
  payment?: InvoicePayment | undefined;
}

export interface CardUsage {
  card: Card;
  /** Limite comprometido (inclui parcelas futuras). */
  used: Cents;
  available: Cents;
  /** 0 a 1 (pode passar de 1 se estourou o limite). */
  usedRatio: number;
  /** Mês (de fechamento) da fatura "atual" = a próxima a vencer (`currentInvoiceMonth` em `src/lib/invoices`). */
  currentInvoiceMonth: YearMonth;
}

export interface CardsService {
  list(): Promise<Card[]>;
  get(id: string): Promise<Card>;
  create(input: CardInput): Promise<Card>;
  update(id: string, patch: CardUpdate): Promise<Card>;
  /** Só remove cartão sem lançamentos; senão lança `ConflictError`. */
  remove(id: string): Promise<void>;
  listWithUsage(): Promise<CardUsage[]>;
  getInvoice(cardId: string, month: YearMonth): Promise<Invoice>;
  /** Faturas com lançamentos (inclui as futuras com parcelas), da mais antiga para a mais nova. */
  listInvoices(cardId: string): Promise<Invoice[]>;
  /**
   * Paga a fatura (já fechada) com uma conta: é aqui que o dinheiro do crédito sai da carteira.
   * Com `expectedAmount` (o total que a pessoa confirmou), recusa com `ValidationError` se o total mudou.
   */
  payInvoice(input: PayInvoiceInput): Promise<InvoicePayment>;
}

// ------------------------------------------------- categorias e tags

export interface CategoriesService {
  list(options?: ListOptions): Promise<Category[]>;
  get(id: string): Promise<Category>;
  create(input: CategoryInput): Promise<Category>;
  update(id: string, patch: CategoryUpdate): Promise<Category>;
  /** Arquiva em vez de excluir. */
  archive(id: string): Promise<Category>;
  unarchive(id: string): Promise<Category>;
  /** Recebe os ids na nova ordem (os que faltarem vão para o fim, na ordem atual). */
  reorder(orderedIds: string[]): Promise<Category[]>;
}

export interface TagsService {
  list(): Promise<Tag[]>;
  create(input: TagInput): Promise<Tag>;
  update(id: string, patch: TagUpdate): Promise<Tag>;
  /** Remove a tag e a tira dos lançamentos. */
  remove(id: string): Promise<void>;
  /** Desvincula a tag da categoria (vira tag livre). O `update` não apaga campos, por isso é separado. */
  unlinkCategory(id: string): Promise<Tag>;
}

// ------------------------------------------------------------ lançamentos

/** Filtros combináveis (todos juntos = E). Dentro de listas (`categoryIds`, `tagIds`) vale "qualquer um". */
export interface TransactionFilters {
  /** Atalho para o mês inteiro. */
  month?: YearMonth | undefined;
  /** Período inclusivo. */
  from?: IsoDate | undefined;
  to?: IsoDate | undefined;
  categoryIds?: string[] | undefined;
  tagIds?: string[] | undefined;
  cardId?: string | undefined;
  accountId?: string | undefined;
  /** Faixa de valor inclusiva, em centavos. */
  minAmount?: Cents | undefined;
  maxAmount?: Cents | undefined;
  /** Busca por descrição ou nome de tag (sem acento, sem diferenciar maiúsculas). */
  text?: string | undefined;
  kind?: TransactionKind | TransactionKind[] | undefined;
  /** Status EFETIVO: pendente com data passada conta como `overdue`. */
  status?: TransactionStatus | TransactionStatus[] | undefined;
  paymentMethod?: PaymentMethod | PaymentMethod[] | undefined;
  purchaseId?: string | undefined;
  debtId?: string | undefined;
}

export interface RemoveTransactionOptions {
  /** Em compra parcelada, remove todas as parcelas. */
  wholePurchase?: boolean | undefined;
}

export interface TransactionsService {
  /** Mais recentes primeiro. O `status` já vem efetivo (atrasado se venceu e não foi pago). */
  list(filters?: TransactionFilters): Promise<Transaction[]>;
  get(id: string): Promise<Transaction>;
  /** No crédito parcelado devolve uma transação por parcela. */
  create(input: TransactionInput): Promise<Transaction[]>;
  /** Vários de uma vez (ex.: repetição): valida todos e grava numa operação só; se um falhar, nenhum é gravado. */
  createMany(inputs: TransactionInput[]): Promise<Transaction[]>;
  update(id: string, patch: TransactionUpdate): Promise<Transaction>;
  remove(id: string, options?: RemoveTransactionOptions): Promise<void>;
  /** Marca como paga/recebida. Crédito não usa isto: pague a fatura. A data do lançamento (vencimento) não muda. */
  markPaid(id: string, input?: MarkPaidInput): Promise<Transaction>;
  markPending(id: string): Promise<Transaction>;
}

// ------------------------------------------------------------------ dívidas

export interface PayInstallmentResult {
  debt: Debt;
  transaction: Transaction;
}

export interface DebtsService {
  list(): Promise<Debt[]>;
  get(id: string): Promise<Debt>;
  /** Gera as parcelas restantes como lançamentos pendentes (a partir do próximo vencimento). */
  create(input: DebtInput): Promise<Debt>;
  update(id: string, patch: DebtUpdate): Promise<Debt>;
  remove(id: string): Promise<void>;
  listInstallments(debtId: string): Promise<Transaction[]>;
  payInstallment(input: PayInstallmentInput): Promise<PayInstallmentResult>;
}

// ------------------------------------------------------------ investimentos

/**
 * Edição de investimento: `null` apaga o vencimento e o indexador (o patch ignora `undefined`).
 * `yieldIndex` e `yieldRate` andam juntos: ou os dois preenchidos, ou os dois `null`.
 */
export type InvestmentPatch = Omit<InvestmentUpdate, 'maturity' | 'yieldIndex' | 'yieldRate'> & {
  maturity?: IsoDate | null | undefined;
  yieldIndex?: YieldIndex | null | undefined;
  yieldRate?: number | null | undefined;
};

export interface InvestmentsService {
  list(): Promise<Investment[]>;
  get(id: string): Promise<Investment>;
  create(input: InvestmentInput): Promise<Investment>;
  update(id: string, patch: InvestmentPatch): Promise<Investment>;
  remove(id: string): Promise<void>;
}

// -------------------------------------------------------------------- metas

export interface GoalProgress {
  goal: Goal;
  /** Valor atual e alvo EFETIVOS (nas metas vinculadas vêm dos investimentos/dívida). */
  current: Cents;
  target: Cents;
  /** 0 a 1. */
  progress: number;
  /** Quanto guardar por mês para chegar no prazo. */
  monthlyNeeded: Cents;
  /** no ritmo / atrasada / adiantada / concluída. */
  pace: GoalPace;
  milestonesReached: number[];
  /** Data do aporte mais recente (só metas `manual`/`monthly`; ausente sem aportes). */
  lastContributionDate?: IsoDate | undefined;
}

export interface AddContributionResult {
  contribution: GoalContribution;
  goal: GoalProgress;
  /** Marcos cruzados por este aporte (o Fox reage a cada um). */
  newMilestones: number[];
  /** `true` se este aporte concluiu a meta (confete + `celebrate`). */
  completed: boolean;
}

export interface GoalsService {
  list(options?: ListOptions): Promise<Goal[]>;
  /** Metas com progresso calculado, por prioridade. */
  listWithProgress(options?: ListOptions): Promise<GoalProgress[]>;
  get(id: string): Promise<GoalProgress>;
  create(input: GoalInput): Promise<Goal>;
  update(id: string, patch: GoalUpdate): Promise<Goal>;
  /** Só para metas `manual` e `monthly` ativas. */
  addContribution(input: GoalContributionInput): Promise<AddContributionResult>;
  listContributions(goalId: string): Promise<GoalContribution[]>;
  pause(id: string): Promise<Goal>;
  /** Reativa uma meta pausada ou arquivada. */
  resume(id: string): Promise<Goal>;
  archive(id: string): Promise<Goal>;
  /** Recebe os ids na nova ordem de prioridade (1 = primeira). */
  reorder(orderedIds: string[]): Promise<Goal[]>;
  /** Copia a configuração com progresso zerado, ativa e na última prioridade. */
  duplicate(id: string): Promise<Goal>;
}

// ---------------------------------------------------------- dicas e ajustes

export interface TipFilters {
  tag?: string | undefined;
  triggerStatus?: MascotState | undefined;
}

export interface TipsService {
  list(filters?: TipFilters): Promise<Tip[]>;
  get(id: string): Promise<Tip>;
}

export interface SettingsService {
  get(): Promise<Settings>;
  update(patch: SettingsUpdate): Promise<Settings>;
}

// -------------------------------------------------------------------- dados

export interface DataService {
  /** Cópia completa dos dados da pessoa (para exportar em JSON). */
  exportAll(): Promise<AppData>;
  /**
   * Grava um `AppData` inteiro de uma vez (importar os dados do navegador). Valida com os schemas
   * (`ValidationError`) e só aceita conta vazia: se já houver contas, cartões ou lançamentos, lança
   * `ConflictError`. Tudo ou nada.
   */
  importAppData(data: AppData): Promise<void>;
}

// -------------------------------------------------------------- automações

/** Dados de um arquivo escolhido pela pessoa (o `File` do navegador serve). */
export interface StatementFile {
  name: string;
  size: number;
  type?: string;
}

export interface StartImportInput {
  file: Blob & StatementFile;
  /** Conta de destino sugerida (a confirmação ainda pode trocar). */
  accountId?: string | undefined;
}

/**
 * Automações do servidor (N8N): o app só lê e grava as linhas que elas usam. Sem as automações ligadas o app
 * funciona igual. No modo demonstração (mock) as configurações ficam no navegador e não há extrato nem dicas por IA.
 */
export interface AutomationsService {
  /** Sem linha salva = tudo desligado (`DEFAULT_NOTIFICATION_SETTINGS`). */
  getSettings(): Promise<NotificationSettings>;
  /** Mescla o patch e grava (cria a linha na primeira vez). Telegram ligado exige o chat id. */
  updateSettings(patch: NotificationSettingsUpdate): Promise<NotificationSettings>;

  /** Dicas do Fox geradas por IA que ainda não venceram, da mais nova para a mais antiga. */
  listFoxMessages(): Promise<FoxMessage[]>;
  markFoxMessageRead(id: string): Promise<FoxMessage>;

  /** Importações de extrato, da mais nova para a mais antiga. */
  listImportJobs(): Promise<ImportJob[]>;
  getImportJob(id: string): Promise<ImportJob>;
  /** Envia o arquivo ao Storage e cria o job `pending`. Só no modo api (no mock lança `ConflictError`). */
  startImport(input: StartImportInput): Promise<ImportJob>;
  /** Job com erro volta para `pending` (o servidor tenta ler de novo). */
  retryImport(id: string): Promise<ImportJob>;
  /** Apaga o job (e as linhas) e o arquivo do Storage. */
  removeImport(id: string): Promise<void>;
  listImportRows(jobId: string): Promise<ImportRow[]>;
  updateImportRow(id: string, patch: ImportRowPatch): Promise<ImportRow>;
  /** Marca ou desmarca todas as linhas da importação de uma vez. */
  setImportRowsSelected(jobId: string, selected: boolean): Promise<void>;
  /** Cria os lançamentos das linhas marcadas (RPC `confirm_import`). Só vale uma vez por importação. */
  confirmImport(input: ConfirmImportInput): Promise<ImportResult>;
}

// ---------------------------------------------------------------- relatórios

export interface MonthOverview extends MonthSummary {
  /** Carteira de hoje (soma dos saldos atuais). */
  wallet: Cents;
  /**
   * Carteira de onde sai a sobra: a de hoje no mês atual, a projetada no início do mês (saldo da projeção no fim
   * do mês anterior) num mês futuro. `null` em mês passado (não há o que prever) ou além do horizonte da projeção.
   */
  monthWallet: Cents | null;
  /** Sobra prevista = `monthWallet` − despesas a pagar do mês (`null` junto com `monthWallet`). */
  leftover: Cents | null;
  leftoverStatus: LeftoverStatus | null;
  netWorth: NetWorth;
}

export interface CashFlowPoint {
  month: YearMonth;
  income: Cents;
  expenses: Cents;
  /** Receitas − despesas do mês. */
  balance: Cents;
}

export interface CategorySpending {
  categoryId: string;
  name: string;
  /** Cor da categoria (dado do usuário). */
  color: string;
  /** Despesas de cada mês do relatório, na ordem de `months`. */
  totals: Cents[];
}

export interface CategorySpendingReport {
  /** Do mais antigo ao mais novo. */
  months: YearMonth[];
  /** Ordenadas pelo total do último mês (maior primeiro). */
  categories: CategorySpending[];
}

export interface ReportsService {
  monthOverview(month: YearMonth): Promise<MonthOverview>;
  /** Fluxo dos `months` meses que terminam em `endMonth` (inclusive), do mais antigo ao mais novo. */
  cashFlow(endMonth: YearMonth, months?: number): Promise<CashFlowPoint[]>;
  netWorth(): Promise<NetWorth>;
  /** Saldo projetado mês a mês a partir do mês atual (§4.6), com o cenário opcional do simulador. */
  projection(months: number, scenario?: ProjectionScenario): Promise<ProjectionResult>;
  /** Despesas por categoria nos `months` meses até `endMonth` (crédito no mês do vencimento da fatura). */
  categorySpending(endMonth: YearMonth, months?: number): Promise<CategorySpendingReport>;
  /** Contas e faturas atrasadas e as que vencem de hoje até `days` dias. */
  upcomingBills(days?: number): Promise<UpcomingBill[]>;
}

// ----------------------------------------------------------------- agregado

export interface Services {
  accounts: AccountsService;
  cards: CardsService;
  categories: CategoriesService;
  tags: TagsService;
  transactions: TransactionsService;
  debts: DebtsService;
  investments: InvestmentsService;
  goals: GoalsService;
  tips: TipsService;
  settings: SettingsService;
  reports: ReportsService;
  data: DataService;
  automations: AutomationsService;
}
