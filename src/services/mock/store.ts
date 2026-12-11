/**
 * Estado da implementação mock: em memória, semeado pelos mocks na 1ª visita e persistido em
 * `localStorage["fng-data-v1"]`. Fora do navegador (testes) cai para um armazenamento em memória.
 *
 * O estado é tratado como IMUTÁVEL: as operações geram novos arrays/objetos e chamam `writeState`.
 * Cada operação roda inteira, de forma síncrona, depois da latência simulada (`run`), então não há
 * condição de corrida entre chamadas concorrentes.
 */
import { todayISO } from '@/lib/dates';
import { generateMockData } from '@/mocks/generator';
import type { AppData, IsoDate } from '@/types/entities';

export const STORAGE_KEY = 'fng-data-v1';
const STORAGE_VERSION = 1;

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

interface MockConfig {
  latencyMs: number;
  storage: StorageLike | null;
  today: () => IsoDate;
}

interface Persisted {
  version: number;
  data: AppData;
}

const memoryStorage = (): StorageLike => {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => void map.set(key, value),
    removeItem: (key) => void map.delete(key),
  };
};

const config: MockConfig = { latencyMs: 150, storage: null, today: () => todayISO() };
let fallbackStorage: StorageLike | null = null;
let state: AppData | null = null;

/** Ajusta o mock (testes e dev): latência, armazenamento e "hoje". Limpa o estado em memória. */
export function configureMock(options: Partial<MockConfig>): void {
  Object.assign(config, options);
  state = null;
}

function getStorage(): StorageLike {
  if (config.storage) return config.storage;
  try {
    // Pode lançar (modo privado, SSR, testes sem DOM).
    if (typeof localStorage !== 'undefined') return localStorage;
  } catch {
    // cai no armazenamento em memória
  }
  fallbackStorage ??= memoryStorage();
  return fallbackStorage;
}

/** "Hoje" do mock. */
export function today(): IsoDate {
  return config.today();
}

const COLLECTIONS = [
  'accounts',
  'cards',
  'categories',
  'tags',
  'transactions',
  'debts',
  'investments',
  'goals',
  'goalContributions',
  'tips',
  'transfers',
  'balanceAdjustments',
  'invoicePayments',
] as const;

function looksLikeAppData(value: unknown): value is AppData {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as Record<string, unknown>;
  return COLLECTIONS.every((key) => Array.isArray(record[key])) && typeof record.settings === 'object';
}

function load(): AppData | null {
  try {
    const raw = getStorage().getItem(STORAGE_KEY);
    if (raw === null) return null;
    const parsed = JSON.parse(raw) as Partial<Persisted>;
    if (parsed.version !== STORAGE_VERSION || !looksLikeAppData(parsed.data)) return null;
    return parsed.data;
  } catch {
    return null;
  }
}

function save(data: AppData): void {
  try {
    const payload: Persisted = { version: STORAGE_VERSION, data };
    getStorage().setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Cota cheia ou armazenamento bloqueado: segue só em memória nesta sessão.
  }
}

/** Estado atual (semeia na 1ª visita ou se o que estava salvo estiver corrompido). */
export function readState(): AppData {
  if (state) return state;
  state = load();
  if (!state) {
    state = generateMockData({ today: config.today() });
    save(state);
  }
  return state;
}

/** Troca o estado e persiste. */
export function writeState(next: AppData): void {
  state = next;
  save(next);
}

/** Apaga o que está salvo e gera os dados fictícios de novo (uso em dev). */
export function resetMockData(): void {
  state = generateMockData({ today: config.today() });
  save(state);
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** Executa uma operação depois da latência simulada. Exceções viram promessa rejeitada. */
export async function run<T>(operation: () => T): Promise<T> {
  if (config.latencyMs > 0) await sleep(config.latencyMs);
  return operation();
}
