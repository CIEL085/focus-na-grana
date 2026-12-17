/** Lógica pura das telas de automações: formulário dos alertas, dicas do Fox por IA e revisão do extrato. */
import { formatBRL } from '@/lib/money';
import type {
  FoxMessage,
  ImportJob,
  ImportRow,
  NotificationSettings,
  NotificationSettingsUpdate,
} from '@/types/automations';
import { TELEGRAM_CHAT_ID_PATTERN } from '@/types/automations';
import type { Category } from '@/types/entities';

// -------------------------------------------------------------- configurações

export interface AutomationsFormValues {
  emailEnabled: boolean;
  telegramEnabled: boolean;
  telegramChatId: string;
  alertsEnabled: boolean;
  /** Texto do Select ("0" a "30"). */
  leadDays: string;
  /** Texto do Select ("0" a "23"). */
  alertHour: string;
  aiTipsEnabled: boolean;
  yieldEnabled: boolean;
}

export const settingsToFormValues = (s: NotificationSettings): AutomationsFormValues => ({
  emailEnabled: s.emailEnabled,
  telegramEnabled: s.telegramEnabled,
  telegramChatId: s.telegramChatId ?? '',
  alertsEnabled: s.alertsEnabled,
  leadDays: String(s.leadDays),
  alertHour: String(s.alertHour),
  aiTipsEnabled: s.aiTipsEnabled,
  yieldEnabled: s.yieldEnabled,
});

export function validateAutomationsForm(
  values: AutomationsFormValues,
):
  | { ok: true; patch: NotificationSettingsUpdate }
  | { ok: false; errors: Partial<Record<keyof AutomationsFormValues, string>> } {
  const errors: Partial<Record<keyof AutomationsFormValues, string>> = {};
  const chatId = values.telegramChatId.trim();
  if (chatId !== '' && !TELEGRAM_CHAT_ID_PATTERN.test(chatId)) {
    errors.telegramChatId = 'Use só números (grupos começam com "-").';
  } else if (values.telegramEnabled && chatId === '') {
    errors.telegramChatId = 'Informe o número do chat para ligar o Telegram.';
  }
  const leadDays = Number(values.leadDays);
  if (!Number.isInteger(leadDays) || leadDays < 0 || leadDays > 30) errors.leadDays = 'De 0 a 30 dias.';
  const alertHour = Number(values.alertHour);
  if (!Number.isInteger(alertHour) || alertHour < 0 || alertHour > 23) errors.alertHour = 'Hora de 0 a 23.';
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    patch: {
      emailEnabled: values.emailEnabled,
      telegramEnabled: values.telegramEnabled,
      telegramChatId: chatId === '' ? null : chatId,
      alertsEnabled: values.alertsEnabled,
      leadDays,
      alertHour,
      aiTipsEnabled: values.aiTipsEnabled,
      yieldEnabled: values.yieldEnabled,
    },
  };
}

export const LEAD_DAY_OPTIONS = Array.from({ length: 31 }, (_, d) => ({
  value: String(d),
  label: d === 0 ? 'No dia do vencimento' : d === 1 ? '1 dia antes' : `${d} dias antes`,
}));

export const HOUR_OPTIONS = Array.from({ length: 24 }, (_, h) => ({
  value: String(h),
  label: `${String(h).padStart(2, '0')}h`,
}));

/** Alertas ligados sem nenhum canal escolhido: nada seria enviado. */
export const alertsWithoutChannel = (
  v: Pick<AutomationsFormValues, 'alertsEnabled' | 'emailEnabled' | 'telegramEnabled'>,
) => v.alertsEnabled && !v.emailEnabled && !v.telegramEnabled;

// ------------------------------------------------------- dicas do Fox (IA)

/** Fala do Fox para uma dica da IA: título e texto, cortados para caber no balão. */
export function foxSpeech(message: Pick<FoxMessage, 'title' | 'body'>, max = 240): string {
  const full = `${message.title.trim()}: ${message.body.trim()}`;
  if (full.length <= max) return full;
  const cut = full.slice(0, max - 1);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
}

/** As dicas que o Fox ainda não "falou" para a pessoa (não lidas), da mais nova para a mais antiga. */
export const unreadFoxMessages = (messages: readonly FoxMessage[] | undefined): FoxMessage[] =>
  (messages ?? []).filter((m) => m.readAt === undefined);

// ------------------------------------------------------------- importação

/** Texto do status de uma importação para a pessoa. */
export function importStatusText(job: Pick<ImportJob, 'status'>): {
  label: string;
  tone: 'info' | 'success' | 'danger' | 'neutral';
} {
  switch (job.status) {
    case 'pending':
      return { label: 'Na fila para ler', tone: 'info' };
    case 'processing':
      return { label: 'Lendo o arquivo', tone: 'info' };
    case 'ready':
      return { label: 'Pronto para revisar', tone: 'success' };
    case 'error':
      return { label: 'Não consegui ler', tone: 'danger' };
    case 'confirmed':
      return { label: 'Importado', tone: 'neutral' };
  }
}

/** Valor da linha como vai ser lançado (com "inverter sinais" aplicado). Centavos com sinal. */
export const effectiveAmount = (row: Pick<ImportRow, 'amount'>, invert: boolean): number =>
  invert ? -row.amount : row.amount;

export type RowDirection = 'income' | 'expense';
export const rowDirection = (row: Pick<ImportRow, 'amount'>, invert: boolean): RowDirection =>
  effectiveAmount(row, invert) < 0 ? 'expense' : 'income';

/** Categorias que servem para a linha: de receita para entrada, de despesa para saída (nada arquivado). */
export function categoriesForRow(
  categories: readonly Category[],
  row: Pick<ImportRow, 'amount'>,
  invert: boolean,
): Category[] {
  const wanted = rowDirection(row, invert);
  return categories.filter((c) => !c.archived && (wanted === 'income' ? c.kind === 'income' : c.kind === 'expense'));
}

/** Categoria da linha só se ela serve ao sentido atual (depois de inverter, a sugerida pode não servir). */
export function validCategoryId(
  row: Pick<ImportRow, 'amount' | 'categoryId'>,
  categories: readonly Category[],
  invert: boolean,
): string | undefined {
  return categoriesForRow(categories, row, invert).find((c) => c.id === row.categoryId)?.id;
}

export interface ReviewSummary {
  total: number;
  selected: number;
  /** Linhas marcadas sem categoria válida: bloqueiam a confirmação. */
  missingCategory: number;
  /** Soma das entradas e das saídas marcadas (centavos, saídas como valor positivo). */
  income: number;
  expenses: number;
}

export function summarizeReview(
  rows: readonly ImportRow[],
  categories: readonly Category[],
  invert: boolean,
): ReviewSummary {
  const summary: ReviewSummary = { total: rows.length, selected: 0, missingCategory: 0, income: 0, expenses: 0 };
  for (const row of rows) {
    if (!row.selected) continue;
    summary.selected += 1;
    if (validCategoryId(row, categories, invert) === undefined) summary.missingCategory += 1;
    const amount = effectiveAmount(row, invert);
    if (amount < 0) summary.expenses += -amount;
    else summary.income += amount;
  }
  return summary;
}

/** Por que o botão "Importar" está desligado (ou `null` se pode confirmar). */
export function confirmBlocker(summary: ReviewSummary, accountId: string | undefined): string | null {
  if (accountId === undefined) return 'Escolha a conta que vai receber os lançamentos.';
  if (summary.selected === 0) return 'Marque ao menos um lançamento.';
  if (summary.missingCategory > 0) {
    return summary.missingCategory === 1
      ? 'Falta escolher a categoria de 1 lançamento.'
      : `Falta escolher a categoria de ${summary.missingCategory} lançamentos.`;
  }
  return null;
}

/** "Importei 38 lançamentos. 2 já estavam na conta e foram pulados." */
export function resultText(result: { created: number; skipped: number; ignored: number }): string {
  const created = result.created === 1 ? 'Importei 1 lançamento' : `Importei ${result.created} lançamentos`;
  const parts = [
    result.skipped > 0
      ? `${result.skipped === 1 ? '1 já estava' : `${result.skipped} já estavam`} na conta e ${result.skipped === 1 ? 'foi pulado' : 'foram pulados'}`
      : null,
    result.ignored > 0
      ? `${result.ignored === 1 ? '1 linha desmarcada ficou' : `${result.ignored} linhas desmarcadas ficaram`} de fora`
      : null,
  ].filter((p): p is string => p !== null);
  return parts.length > 0 ? `${created}. ${parts.join('; ')}.` : `${created}.`;
}

/** Texto do total para a barra de resumo. */
export const reviewTotalsText = (s: ReviewSummary): string =>
  `${formatBRL(s.income)} em entradas e ${formatBRL(s.expenses)} em saídas`;
