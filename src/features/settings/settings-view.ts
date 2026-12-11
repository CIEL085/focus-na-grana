/** Lógica pura de Configurações: perfil, exportação dos dados e a confirmação forte do "restaurar". */
import type { AppData, IsoDate, Settings } from '@/types/entities';
import { settingsUpdateSchema, type SettingsUpdate } from '@/types/schemas';

export interface ProfileFormValues {
  displayName: string;
  /** Texto do Select ("1" a "28"). */
  monthStartDay: string;
}

export const profileToFormValues = (s: Settings): ProfileFormValues => ({
  displayName: s.displayName,
  monthStartDay: String(s.monthStartDay),
});

export function validateProfileForm(
  values: ProfileFormValues,
): { ok: true; patch: SettingsUpdate } | { ok: false; errors: Partial<Record<keyof ProfileFormValues, string>> } {
  const patch: SettingsUpdate = { displayName: values.displayName.trim(), monthStartDay: Number(values.monthStartDay) };
  const parsed = settingsUpdateSchema.safeParse(patch);
  if (parsed.success) return { ok: true, patch };
  const errors: Partial<Record<keyof ProfileFormValues, string>> = {};
  for (const issue of parsed.error.issues) {
    const key = issue.path[0];
    if ((key === 'displayName' || key === 'monthStartDay') && errors[key] === undefined) errors[key] = issue.message;
  }
  return { ok: false, errors };
}

/** Palavra que a pessoa digita para confirmar a restauração dos dados de exemplo. */
export const RESET_CONFIRM_WORD = 'RESTAURAR';

/** Aceita com ou sem maiúsculas e espaços nas pontas; qualquer outra coisa não confirma. */
export function isResetConfirmed(text: string): boolean {
  return text.trim().toUpperCase() === RESET_CONFIRM_WORD;
}

export const exportFileName = (today: IsoDate) => `focus-na-grana-${today}.json`;

/** JSON legível, com o momento da exportação, para a pessoa guardar ou abrir em outro programa. */
export function serializeExport(data: AppData, exportedAt: string): string {
  return JSON.stringify({ app: 'Focus na Grana', exportedAt, data }, null, 2);
}

/** Dias possíveis do início do mês financeiro (1–28, igual ao schema). */
export const MONTH_START_DAYS = Array.from({ length: 28 }, (_, i) => i + 1);
