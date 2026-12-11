/**
 * Estado da implementação mock: semeado pelos mocks na 1ª visita e persistido em
 * `localStorage["fng-data-v1"]`. Fora do navegador (testes) cai para um armazenamento em memória.
 *
 * Consistência (sem banco transacional):
 * - O armazenamento é a fonte da verdade. `readState` relê o que está salvo a cada operação (só reparseia se o
 *   texto mudou), então uma aba nunca grava em cima de um estado velho de outra aba.
 * - Cada operação roda inteira e de forma síncrona DEPOIS da latência simulada (`run`): ler, alterar e gravar
 *   acontecem sem nenhuma pausa no meio, então não há condição de corrida dentro da aba nem entre abas
 *   (o `localStorage` é compartilhado e síncrono).
 * - O estado salvo é validado com os schemas Zod; se estiver inválido, é descartado e o seed é gerado de novo.
 * - Falha ao gravar (cota cheia, armazenamento bloqueado) vira `PersistenceError`: a operação falha de verdade
 *   em vez de "dar certo" só até recarregar a página.
 * - O estado é tratado como IMUTÁVEL e `run` devolve cópias: quem consome não mexe no estado interno.
 */
import { todayISO } from '@/lib/dates';
import { invoiceMonthForCard } from '@/lib/invoices';
import { generateMockData } from '@/mocks/generator';
import type { AppData, Card, IsoDate } from '@/types/entities';
import { appDataSchema } from '@/types/schemas';

import { PersistenceError, ServiceError } from '../errors';

export const STORAGE_KEY = 'fng-data-v1';
const STORAGE_VERSION = 2;
/** Onde vai o texto original quando o estado salvo é inválido, antes de o seed sobrescrever tudo. */
export const CORRUPT_KEY = `${STORAGE_KEY}-corrompido`;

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
  data: unknown;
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
/** Último texto lido/gravado e o estado que ele representa (evita reparsear a cada leitura). */
let cache: { raw: string; data: AppData } | null = null;
/** Seed que não coube no armazenamento: vale só nesta sessão (leituras funcionam, gravações falham). */
let volatile: AppData | null = null;

/** Ajusta o mock (testes e dev): latência, armazenamento e "hoje". Limpa o estado em memória. */
export function configureMock(options: Partial<MockConfig>): void {
  Object.assign(config, options);
  cache = null;
  volatile = null;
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

function warn(message: string): void {
  if (import.meta.env.DEV) console.warn(`[mock] ${message}`);
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * v1 → v2: lançamentos de crédito sem `invoiceMonth` ganham o mês calculado pela regra atual do cartão (o melhor
 * que dá, o dado antigo não guardou a regra de então) e parcelas de 0 centavos (bug de build antigo) são descartadas,
 * só o registro. Dado fora do formato é deixado como está para o schema decidir.
 */
export function migrateV1(data: unknown): unknown {
  if (!isRecord(data) || !Array.isArray(data.transactions)) return data;
  const cards = new Map<string, Card>();
  if (Array.isArray(data.cards))
    for (const c of data.cards) if (isRecord(c)) cards.set(String(c.id), c as unknown as Card);
  const transactions = (data.transactions as unknown[])
    .filter((t) => !(isRecord(t) && t.amount === 0))
    .map((t): unknown => {
      if (!isRecord(t) || t.paymentMethod !== 'credit' || t.invoiceMonth !== undefined) return t;
      const card = cards.get(String(t.cardId));
      if (!card || typeof t.date !== 'string') return t;
      try {
        return {
          ...t,
          invoiceMonth: invoiceMonthForCard(t.date, card, (isRecord(t.installment) ? Number(t.installment.n) : 1) - 1),
        };
      } catch {
        return t; // data inválida: o schema cuida
      }
    });
  return { ...data, transactions };
}

/** Guarda o texto que vai ser descartado em outra chave (melhor esforço) para o usuário não perder tudo em silêncio. */
function backupCorrupt(raw: string): void {
  try {
    getStorage().setItem(CORRUPT_KEY, raw);
    warn(`Texto original guardado em "${CORRUPT_KEY}".`);
  } catch {
    warn('Não foi possível guardar o texto original antes de descartar.');
  }
}

/** Estado salvo, validado. `null` se não há nada salvo ou se o que há é inválido (descartado). */
function load(): AppData | null {
  let raw: string | null;
  try {
    raw = getStorage().getItem(STORAGE_KEY);
  } catch {
    return null;
  }
  if (raw === null) return null;
  if (cache?.raw === raw) return cache.data;
  try {
    const parsed = JSON.parse(raw) as Partial<Persisted> | null;
    const version = parsed?.version;
    if (typeof version === 'number' && version > STORAGE_VERSION) {
      // Não descarta nem semeia por cima: os dados são de uma versão mais nova do app.
      throw new ServiceError('conflict', 'Dados salvos por uma versão mais nova do app; recarregue a página.');
    }
    if (version !== STORAGE_VERSION && version !== 1) {
      warn(`Versão salva (${String(version)}) desconhecida: dados descartados e seed refeito.`);
      backupCorrupt(raw);
      return null;
    }
    const result = appDataSchema.safeParse(version === 1 ? migrateV1(parsed?.data) : parsed?.data);
    if (!result.success) {
      warn(`Estado salvo inválido (${result.error.issues[0]?.message ?? 'formato'}): descartado e seed refeito.`);
      backupCorrupt(raw);
      return null;
    }
    cache = { raw, data: result.data };
    if (version === 1) {
      try {
        writeState(result.data); // grava já migrado (v2); se falhar, segue com o migrado em memória
      } catch {
        // o texto v1 continua salvo e é migrado de novo na próxima leitura
      }
    }
    return result.data;
  } catch (error) {
    if (error instanceof ServiceError) throw error;
    warn('Estado salvo ilegível (JSON inválido): descartado e seed refeito.');
    backupCorrupt(raw);
    return null;
  }
}

/** Troca o estado e persiste. Se não conseguir gravar, lança `PersistenceError` e nada muda. */
export function writeState(next: AppData): void {
  const raw = JSON.stringify({ version: STORAGE_VERSION, data: next } satisfies Persisted);
  try {
    getStorage().setItem(STORAGE_KEY, raw);
  } catch {
    throw new PersistenceError();
  }
  cache = { raw, data: next };
  volatile = null;
}

function seed(): AppData {
  const data = generateMockData({ today: config.today() });
  try {
    writeState(data);
  } catch {
    warn('Não foi possível gravar os dados fictícios no navegador: valem só nesta sessão.');
    cache = null;
    volatile = data;
  }
  return data;
}

/** Estado atual, relido do armazenamento (semeia na 1ª visita ou se o que estava salvo for inválido). */
export function readState(): AppData {
  const loaded = load();
  if (loaded) {
    volatile = null;
    return loaded;
  }
  return volatile ?? seed();
}

/** Apaga o que está salvo e gera os dados fictícios de novo (uso em dev). */
export function resetMockData(): void {
  volatile = null;
  writeState(generateMockData({ today: config.today() }));
}

/**
 * Avisa quando OUTRA aba grava os dados (evento `storage`). A camada de queries usa isto para invalidar
 * tudo. Devolve a função que cancela a inscrição. Fora do navegador não faz nada.
 */
export function subscribeToExternalChanges(listener: () => void): () => void {
  if (typeof window === 'undefined') return () => undefined;
  const onStorage = (event: StorageEvent): void => {
    if (event.key === null || event.key === STORAGE_KEY) listener();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener('storage', onStorage);
  };
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Executa uma operação depois da latência simulada. Exceções viram promessa rejeitada e o resultado
 * é uma CÓPIA, desacoplada do estado interno.
 */
export async function run<T>(operation: () => T): Promise<T> {
  if (config.latencyMs > 0) await sleep(config.latencyMs);
  return structuredClone(operation());
}
