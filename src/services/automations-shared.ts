/** Regras das automações usadas pelo mock e pela implementação Supabase (uma só cópia). */
import {
  DEFAULT_NOTIFICATION_SETTINGS,
  notificationSettingsUpdateSchema,
  type ImportKind,
  type NotificationSettings,
  type NotificationSettingsUpdate,
} from '@/types/automations';

import { ValidationError } from './errors';

/** Limite do bucket `extratos` (5 MiB). */
export const MAX_STATEMENT_BYTES = 5 * 1024 * 1024;

export const STATEMENT_NEEDS_ACCOUNT_MESSAGE =
  'A importação de extrato precisa de uma conta no app. Entre ou crie a sua para usar.';

/** Tipo (`csv`/`ofx`), extensão do arquivo no Storage e `contentType` por extensão. A política do bucket só aceita estas. */
const STATEMENT_TYPES = {
  csv: { kind: 'csv', contentType: 'text/csv' },
  txt: { kind: 'csv', contentType: 'text/plain' },
  ofx: { kind: 'ofx', contentType: 'application/x-ofx' },
} as const satisfies Record<string, { kind: ImportKind; contentType: string }>;

export interface StatementFileInfo {
  extension: keyof typeof STATEMENT_TYPES;
  kind: ImportKind;
  contentType: string;
}

/** `null` se a extensão não é de extrato (aceitamos `.csv`, `.txt` e `.ofx`, em qualquer caixa). */
export function statementFileInfo(fileName: string): StatementFileInfo | null {
  const match = /\.([a-z0-9]+)$/i.exec(fileName.trim());
  const extension = match?.[1]?.toLowerCase();
  if (extension === undefined || !(extension in STATEMENT_TYPES)) return null;
  const ext = extension as keyof typeof STATEMENT_TYPES;
  return { extension: ext, ...STATEMENT_TYPES[ext] };
}

/** Confere nome e tamanho do arquivo antes de enviar. Lança `ValidationError` (path `file`). */
export function assertStatementFile(file: { name: string; size: number }): StatementFileInfo {
  const info = statementFileInfo(file.name);
  if (info === null) {
    throw new ValidationError([{ path: 'file', message: 'Envie um arquivo .csv, .ofx ou .txt do seu banco.' }]);
  }
  if (file.size === 0) throw new ValidationError([{ path: 'file', message: 'O arquivo está vazio.' }]);
  if (file.size > MAX_STATEMENT_BYTES) {
    throw new ValidationError([{ path: 'file', message: 'O arquivo passa de 5 MB. Exporte um período menor.' }]);
  }
  return info;
}

/** Configurações com o patch aplicado e validado (`ValidationError`); o Telegram ligado exige o chat id. */
export function mergeNotificationSettings(
  current: NotificationSettings,
  patch: NotificationSettingsUpdate,
): NotificationSettings {
  const parsed = notificationSettingsUpdateSchema.safeParse(patch);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message })),
    );
  }
  const { telegramChatId, ...rest } = parsed.data;
  const defined = Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== undefined));
  const merged: NotificationSettings = { ...current, ...defined };
  if (telegramChatId === null) delete merged.telegramChatId;
  else if (telegramChatId !== undefined) merged.telegramChatId = telegramChatId;
  if (merged.telegramEnabled && merged.telegramChatId === undefined) {
    throw new ValidationError([{ path: 'telegramChatId', message: 'Informe o número do chat para ligar o Telegram.' }]);
  }
  return merged;
}

export function defaultNotificationSettings(): NotificationSettings {
  return { ...DEFAULT_NOTIFICATION_SETTINGS };
}

/** Dica ainda válida para mostrar: não venceu. */
export function isFoxMessageActive(expiresAt: string, now: Date = new Date()): boolean {
  const time = Date.parse(expiresAt);
  return Number.isNaN(time) || time > now.getTime();
}
