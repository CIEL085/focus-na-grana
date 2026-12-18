/**
 * Automações no modo demonstração. As automações de verdade rodam no servidor (N8N) e só existem com conta:
 * aqui as configurações ficam no navegador (`fng-automations-v1`, fora do `AppData` exportado), não há dicas
 * por IA nem importação de extrato (`startImport` explica que precisa de conta).
 */
import { notificationSettingsUpdateSchema, type NotificationSettings } from '@/types/automations';

import {
  defaultNotificationSettings,
  mergeNotificationSettings,
  STATEMENT_NEEDS_ACCOUNT_MESSAGE,
} from '../automations-shared';
import { ConflictError, NotFoundError } from '../errors';
import type { AutomationsService } from '../types';
import { run } from './store';

export const AUTOMATIONS_STORAGE_KEY = 'fng-automations-v1';

let memory: NotificationSettings | null = null;

function readSettings(): NotificationSettings {
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(AUTOMATIONS_STORAGE_KEY);
      if (raw !== null) {
        // Aproveita o schema do patch para validar o que está salvo (texto adulterado cai nos padrões).
        const parsed = notificationSettingsUpdateSchema.safeParse(JSON.parse(raw));
        if (parsed.success) return mergeNotificationSettings(defaultNotificationSettings(), parsed.data);
        return defaultNotificationSettings();
      }
    }
  } catch {
    // armazenamento bloqueado ou JSON ilegível: usa a cópia em memória
  }
  return memory ?? defaultNotificationSettings();
}

function writeSettings(settings: NotificationSettings): void {
  memory = settings;
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(AUTOMATIONS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // sem armazenamento: vale só nesta sessão
  }
}

/** Volta as configurações da demonstração ao padrão (testes e "restaurar dados de exemplo"). */
export function resetMockAutomations(): void {
  memory = null;
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(AUTOMATIONS_STORAGE_KEY);
  } catch {
    // nada a limpar
  }
}

export function createAutomationsService(): AutomationsService {
  return {
    getSettings: () => run(readSettings),
    updateSettings: (patch) =>
      run(() => {
        const next = mergeNotificationSettings(readSettings(), patch);
        writeSettings(next);
        return next;
      }),

    listFoxMessages: () => run(() => []),
    markFoxMessageRead: () => Promise.reject(new NotFoundError('Dica do Fox')),

    listImportJobs: () => run(() => []),
    getImportJob: () => Promise.reject(new NotFoundError('Importação')),
    startImport: () => Promise.reject(new ConflictError(STATEMENT_NEEDS_ACCOUNT_MESSAGE)),
    retryImport: () => Promise.reject(new NotFoundError('Importação')),
    removeImport: () => Promise.reject(new NotFoundError('Importação')),
    listImportRows: () => run(() => []),
    updateImportRow: () => Promise.reject(new NotFoundError('Linha do extrato')),
    setImportRowsSelected: () => Promise.reject(new NotFoundError('Importação')),
    confirmImport: () => Promise.reject(new NotFoundError('Importação')),
  };
}
