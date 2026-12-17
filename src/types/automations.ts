/**
 * Automações da Fase 2 (Etapa 7): configurações dos alertas, dicas do Fox por IA e importação de extrato.
 * Tipos e schemas ficam num arquivo próprio (não mexem em `AppData`, que é o formato exportado/importado).
 * As automações rodam no servidor (N8N); o app só lê e grava estas linhas.
 */
import { z } from 'zod';

import type { Cents, Id, IsoDate, MascotState } from './entities';
import { mascotStateSchema } from './schemas';

// ------------------------------------------------------------ configurações

export interface NotificationSettings {
  /** O e-mail de destino é o do login. */
  emailEnabled: boolean;
  telegramEnabled: boolean;
  /** Número do chat com o bot (grupos começam com `-`). */
  telegramChatId?: string | undefined;
  /** Alertas de vencimento. */
  alertsEnabled: boolean;
  /** Antecedência em dias (0 a 30). */
  leadDays: number;
  /** Hora local do envio (0 a 23). */
  alertHour: number;
  /** Dicas do Fox por IA (manda só totais por categoria a um modelo de linguagem). */
  aiTipsEnabled: boolean;
  /** Rentabilidade dos investimentos com indexador (CDI/Selic). */
  yieldEnabled: boolean;
}

/** Quem nunca abriu esta tela não tem linha no banco: nenhuma automação está ligada. */
export const DEFAULT_NOTIFICATION_SETTINGS: NotificationSettings = {
  emailEnabled: true,
  telegramEnabled: false,
  alertsEnabled: false,
  leadDays: 3,
  alertHour: 8,
  aiTipsEnabled: false,
  yieldEnabled: false,
};

export const TELEGRAM_CHAT_ID_PATTERN = /^-?\d{1,20}$/;

export const notificationSettingsUpdateSchema = z
  .object({
    emailEnabled: z.boolean(),
    telegramEnabled: z.boolean(),
    /** `null` apaga o chat id. */
    telegramChatId: z
      .string()
      .trim()
      .regex(TELEGRAM_CHAT_ID_PATTERN, { error: 'Use só números (grupos começam com "-").' })
      .nullable(),
    alertsEnabled: z.boolean(),
    leadDays: z.int({ error: 'Informe um número inteiro de dias.' }).min(0, { error: 'De 0 a 30 dias.' }).max(30, {
      error: 'De 0 a 30 dias.',
    }),
    alertHour: z.int({ error: 'Informe a hora (0 a 23).' }).min(0, { error: 'Hora de 0 a 23.' }).max(23, {
      error: 'Hora de 0 a 23.',
    }),
    aiTipsEnabled: z.boolean(),
    yieldEnabled: z.boolean(),
  })
  .partial();
export type NotificationSettingsUpdate = z.input<typeof notificationSettingsUpdateSchema>;

// -------------------------------------------------------- dicas do Fox (IA)

export interface FoxMessage {
  id: Id;
  /** Semana ISO da leva (`2026-W51`). */
  week: string;
  /** 1 a 5 dentro da semana. */
  position: number;
  title: string;
  body: string;
  /** Estado do Fox sugerido pela IA (opcional). */
  mascotState?: MascotState | undefined;
  /** Ausente = ainda não lida. */
  readAt?: string | undefined;
  /** Depois disso o app ignora a dica. */
  expiresAt: string;
  createdAt: string;
}

export function parseMascotState(value: unknown): MascotState | undefined {
  const parsed = mascotStateSchema.safeParse(value);
  return parsed.success ? parsed.data : undefined;
}

// ------------------------------------------------------ importação de extrato

export type ImportKind = 'csv' | 'ofx';
export type ImportStatus = 'pending' | 'processing' | 'ready' | 'error' | 'confirmed';

export interface ImportJob {
  id: Id;
  kind: ImportKind;
  originalName?: string | undefined;
  accountId?: Id | undefined;
  status: ImportStatus;
  /** Em pt-BR, escrita pelo N8N quando o arquivo não pôde ser lido. */
  errorMessage?: string | undefined;
  rowsCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface ImportRow {
  id: Id;
  jobId: Id;
  position: number;
  date: IsoDate;
  description: string;
  /** Centavos COM SINAL, como veio no arquivo (negativo = saída). */
  amount: Cents;
  categoryId?: Id | undefined;
  /** `false` = a linha não entra na importação. */
  selected: boolean;
}

export const importRowPatchSchema = z
  .object({
    /** `null` tira a categoria. */
    categoryId: z.string().min(1, { error: 'Identificador obrigatório.' }).nullable(),
    description: z
      .string()
      .trim()
      .min(1, { error: 'Informe a descrição.' })
      .max(120, { error: 'Máximo de 120 caracteres.' }),
    selected: z.boolean(),
  })
  .partial();
export type ImportRowPatch = z.input<typeof importRowPatchSchema>;

/** Formas de pagamento que fazem sentido para o que veio de um extrato (crédito exigiria cartão). */
export const importPaymentMethodSchema = z.enum(['pix', 'debit', 'cash']);

export const confirmImportInputSchema = z.object({
  jobId: z.string().min(1, { error: 'Identificador obrigatório.' }),
  accountId: z.string().min(1, { error: 'Escolha a conta que vai receber os lançamentos.' }),
  paymentMethod: importPaymentMethodSchema.optional(),
  /** Extrato de cartão traz compras como valor positivo: inverte o sinal de todas as linhas. */
  invertSigns: z.boolean().optional(),
});
export type ConfirmImportInput = z.input<typeof confirmImportInputSchema>;

export interface ImportResult {
  /** Lançamentos criados. */
  created: number;
  /** Linhas puladas por já existir um lançamento igual. */
  skipped: number;
  /** Linhas desmarcadas na revisão. */
  ignored: number;
}
