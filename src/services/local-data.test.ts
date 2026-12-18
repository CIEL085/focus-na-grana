import { describe, expect, it } from 'vitest';

import { generateMockData } from '@/mocks/generator';
import type { AppData } from '@/types/entities';

import {
  clearLocalData,
  describeLocalData,
  detectLocalData,
  dismissOffer,
  hasUserData,
  isOfferDismissed,
  LOCAL_STORAGE_KEY,
  type StorageLike,
} from './local-data';

function memoryStorage(initial: Record<string, string> = {}): StorageLike {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => void map.set(key, value),
    removeItem: (key) => void map.delete(key),
  };
}

const saved = (data: unknown, version = 2) => JSON.stringify({ version, data });

describe('hasUserData', () => {
  it('o seed de demonstração puro (de qualquer dia) não conta como dado da pessoa', () => {
    for (const today of ['2026-01-15', '2026-12-10', '2027-06-30'] as const) {
      expect(hasUserData(generateMockData({ today }))).toBe(false);
    }
  });

  it('um lançamento criado pela pessoa conta', () => {
    const seed = generateMockData({ today: '2026-12-10' });
    const [first] = seed.transactions;
    if (!first) throw new Error('seed sem lançamentos');
    const withOwn: AppData = { ...seed, transactions: [...seed.transactions, { ...first, id: crypto.randomUUID() }] };
    expect(hasUserData(withOwn)).toBe(true);
  });

  it('uma categoria ou conta nova também conta', () => {
    const seed = generateMockData({ today: '2026-12-10' });
    const [category] = seed.categories;
    const [account] = seed.accounts;
    if (!category || !account) throw new Error('seed incompleto');
    expect(hasUserData({ ...seed, categories: [...seed.categories, { ...category, id: crypto.randomUUID() }] })).toBe(
      true,
    );
    expect(hasUserData({ ...seed, accounts: [...seed.accounts, { ...account, id: crypto.randomUUID() }] })).toBe(true);
  });
});

describe('detectLocalData', () => {
  const seed = generateMockData({ today: '2026-12-10' });
  const [tx] = seed.transactions;
  if (!tx) throw new Error('seed sem lançamentos');
  const own: AppData = { ...seed, transactions: [...seed.transactions, { ...tx, id: crypto.randomUUID() }] };

  it('não há nada salvo, ou só o seed: não oferece', () => {
    expect(detectLocalData(memoryStorage())).toBeNull();
    expect(detectLocalData(memoryStorage({ [LOCAL_STORAGE_KEY]: saved(seed) }))).toBeNull();
  });

  it('com dados da pessoa devolve os dados e o resumo', () => {
    const found = detectLocalData(memoryStorage({ [LOCAL_STORAGE_KEY]: saved(own) }));
    expect(found?.data.transactions).toHaveLength(own.transactions.length);
    expect(found?.summary).toMatchObject({ accounts: own.accounts.length, transactions: own.transactions.length });
  });

  it('texto inválido, versão desconhecida ou formato fora do schema: ignora sem lançar', () => {
    expect(detectLocalData(memoryStorage({ [LOCAL_STORAGE_KEY]: '{não é json' }))).toBeNull();
    expect(detectLocalData(memoryStorage({ [LOCAL_STORAGE_KEY]: saved(own, 99) }))).toBeNull();
    expect(detectLocalData(memoryStorage({ [LOCAL_STORAGE_KEY]: saved({ accounts: 'x' }) }))).toBeNull();
    expect(detectLocalData(memoryStorage({ [LOCAL_STORAGE_KEY]: 'null' }))).toBeNull();
  });

  it('sem armazenamento (bloqueado) não oferece', () => {
    expect(detectLocalData(undefined)).toBeNull();
    const broken: StorageLike = {
      getItem: () => {
        throw new Error('bloqueado');
      },
      setItem: () => undefined,
      removeItem: () => undefined,
    };
    expect(detectLocalData(broken)).toBeNull();
  });

  it('apagar a cópia faz a detecção parar de achar', () => {
    const storage = memoryStorage({ [LOCAL_STORAGE_KEY]: saved(own) });
    expect(detectLocalData(storage)).not.toBeNull();
    clearLocalData(storage);
    expect(detectLocalData(storage)).toBeNull();
  });
});

describe('describeLocalData e convite', () => {
  it('descreve só o que existe, no singular e no plural', () => {
    const base = { accounts: 0, cards: 0, transactions: 0, debts: 0, investments: 0, goals: 0 };
    expect(describeLocalData({ ...base, accounts: 2, cards: 1, transactions: 340 })).toBe(
      '2 contas, 1 cartão e 340 lançamentos',
    );
    expect(describeLocalData({ ...base, goals: 1 })).toBe('1 meta');
    expect(describeLocalData(base)).toBe('configurações e categorias');
  });

  it('"agora não" é lembrado', () => {
    const storage = memoryStorage();
    expect(isOfferDismissed(storage)).toBe(false);
    dismissOffer(storage);
    expect(isOfferDismissed(storage)).toBe(true);
  });
});
