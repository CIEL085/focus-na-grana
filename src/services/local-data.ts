/**
 * "Importar dados deste navegador" (PLANEJAMENTO-FASE-2 §4): quem usou a Fase 1 tem os dados em
 * `localStorage["fng-data-v1"]`. Aqui ficam só as regras puras: achar esses dados, decidir se eles são mais que o
 * seed de demonstração e descrevê-los. Quem usa isto só existe no modo api.
 *
 * Como saber se não é só o seed: o seed (`generateMockData`) dá a cada registro um id determinístico
 * (`seedUuid('tx-0001')`...), enquanto o que a pessoa cria usa `crypto.randomUUID()`. Se existe QUALQUER registro
 * com id fora do seed (conta, cartão, lançamento, meta, categoria...), há dado da pessoa.
 * shortcut: editar só registros do seed (renomear a conta de exemplo, por exemplo) não conta como dado da pessoa;
 * trocar por comparar o conteúdo exigiria saber a data âncora do seed. Dá para importar pelo botão das Configurações.
 */
import { CAT, DEFAULT_CATEGORIES, TAG } from '@/mocks/catalog';
import { ACC, CARD, DEBT, GOAL, INV } from '@/mocks/generator';
import { seedUuid } from '@/mocks/prng';
import { migrateV1 } from './mock/store';
import type { AppData } from '@/types/entities';
import { appDataSchema } from '@/types/schemas';

export const LOCAL_STORAGE_KEY = 'fng-data-v1';
/** "Agora não": o convite automático não volta. O botão das Configurações continua lá. */
export const LOCAL_IMPORT_DISMISSED_KEY = 'fng-local-import-dismissed';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface LocalDataSummary {
  accounts: number;
  cards: number;
  transactions: number;
  debts: number;
  investments: number;
  goals: number;
}

export interface LocalData {
  data: AppData;
  summary: LocalDataSummary;
}

/** Quantos registros de cada tipo o gerador do seed chega a criar (folga grande: ele cria ~1 mil lançamentos). */
const SEED_SEQUENCE_LIMIT = 5000;
const SEQUENCES = ['tx', 'purchase', 'trf', 'adj', 'pay', 'gc'] as const;

let seedIds: ReadonlySet<string> | undefined;

function getSeedIds(): ReadonlySet<string> {
  if (seedIds) return seedIds;
  const ids = new Set<string>();
  for (const group of [ACC, CARD, DEBT, INV, GOAL, CAT, TAG]) for (const id of Object.values(group)) ids.add(id);
  for (const category of DEFAULT_CATEGORIES) ids.add(category.id);
  for (const prefix of SEQUENCES) {
    for (let n = 1; n <= SEED_SEQUENCE_LIMIT; n++) ids.add(seedUuid(`${prefix}-${String(n).padStart(4, '0')}`));
  }
  seedIds = ids;
  return ids;
}

/** `true` se há ao menos um registro que não veio do seed de demonstração. */
export function hasUserData(data: AppData): boolean {
  const known = getSeedIds();
  const collections: { id: string }[][] = [
    data.accounts,
    data.cards,
    data.categories,
    data.tags,
    data.transactions,
    data.debts,
    data.investments,
    data.goals,
    data.goalContributions,
    data.transfers,
    data.balanceAdjustments,
    data.invoicePayments,
  ];
  return collections.some((items) => items.some((item) => !known.has(item.id)));
}

/** Os dados deste navegador, se existirem, forem válidos e tiverem algo além do seed. Nunca lança. */
export function detectLocalData(storage: StorageLike | undefined = safeLocalStorage()): LocalData | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(LOCAL_STORAGE_KEY);
    if (raw === null) return null;
    const parsed = JSON.parse(raw) as { version?: unknown; data?: unknown } | null;
    if (parsed === null || (parsed.version !== 1 && parsed.version !== 2)) return null;
    const result = appDataSchema.safeParse(parsed.version === 1 ? migrateV1(parsed.data) : parsed.data);
    if (!result.success || !hasUserData(result.data)) return null;
    const d = result.data;
    return {
      data: d,
      summary: {
        accounts: d.accounts.length,
        cards: d.cards.length,
        transactions: d.transactions.length,
        debts: d.debts.length,
        investments: d.investments.length,
        goals: d.goals.length,
      },
    };
  } catch {
    return null;
  }
}

const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

/** "2 contas, 1 cartão e 340 lançamentos" (só o que existe). */
export function describeLocalData(s: LocalDataSummary): string {
  const parts = [
    s.accounts > 0 ? plural(s.accounts, 'conta', 'contas') : null,
    s.cards > 0 ? plural(s.cards, 'cartão', 'cartões') : null,
    s.transactions > 0 ? plural(s.transactions, 'lançamento', 'lançamentos') : null,
    s.debts > 0 ? plural(s.debts, 'dívida', 'dívidas') : null,
    s.investments > 0 ? plural(s.investments, 'investimento', 'investimentos') : null,
    s.goals > 0 ? plural(s.goals, 'meta', 'metas') : null,
  ].filter((p): p is string => p !== null);
  if (parts.length === 0) return 'configurações e categorias';
  if (parts.length === 1) return parts[0] ?? '';
  return `${parts.slice(0, -1).join(', ')} e ${parts[parts.length - 1] ?? ''}`;
}

/** Apaga a cópia deste navegador (só depois de a pessoa confirmar). */
export function clearLocalData(storage: StorageLike | undefined = safeLocalStorage()): void {
  storage?.removeItem(LOCAL_STORAGE_KEY);
  storage?.removeItem(`${LOCAL_STORAGE_KEY}-corrompido`);
}

export function safeLocalStorage(): StorageLike | undefined {
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage;
  } catch {
    return undefined; // acesso bloqueado (modo privado)
  }
}

export function isOfferDismissed(storage: StorageLike | undefined = safeLocalStorage()): boolean {
  try {
    return storage?.getItem(LOCAL_IMPORT_DISMISSED_KEY) === '1';
  } catch {
    return false;
  }
}

export function dismissOffer(storage: StorageLike | undefined = safeLocalStorage()): void {
  try {
    storage?.setItem(LOCAL_IMPORT_DISMISSED_KEY, '1');
  } catch {
    // sem armazenamento: o convite volta na próxima visita, sem problema
  }
}
