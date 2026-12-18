/**
 * Testes que só fazem sentido no mock: `localStorage`, migração de versão, estado corrompido, cota cheia e o
 * evento `storage` entre abas. O comportamento dos serviços (regras, erros) fica na suíte de contrato
 * (`src/services/contract`), que roda neste mock e no Supabase.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { appDataSchema } from '@/types/schemas';
import type { TransactionInput } from '@/types/schemas';
import { CAT } from '@/mocks/catalog';
import { ACC } from '@/mocks/generator';

import { PersistenceError } from '../errors';
import { createMockServices } from './index';
import {
  configureMock,
  readState,
  resetMockData,
  STORAGE_KEY,
  subscribeToExternalChanges,
  type StorageLike,
} from './store';

const TODAY = '2026-12-10';

function memoryStorage(): StorageLike & { map: Map<string, string>; failWrites: boolean; writes: number } {
  const map = new Map<string, string>();
  const storage = {
    map,
    failWrites: false,
    writes: 0,
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (storage.failWrites) throw new Error('QuotaExceededError');
      storage.writes++;
      map.set(key, value);
    },
    removeItem: (key: string) => void map.delete(key),
  };
  return storage;
}

let storage: ReturnType<typeof memoryStorage>;
let svc: ReturnType<typeof createMockServices>;

beforeEach(() => {
  storage = memoryStorage();
  configureMock({ latencyMs: 0, storage, today: () => TODAY });
  svc = createMockServices();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('persistência', () => {
  it('semeia na 1ª visita e grava em fng-data-v1', async () => {
    expect(storage.map.has(STORAGE_KEY)).toBe(false);
    await svc.accounts.list();
    expect(storage.map.has(STORAGE_KEY)).toBe(true);
    expect(STORAGE_KEY).toBe('fng-data-v1');
  });

  it('o que foi gravado sobrevive a um recarregamento', async () => {
    await svc.tags.create({ name: 'novatag', color: '#112233' });
    configureMock({ latencyMs: 0, storage, today: () => TODAY }); // "recarrega": limpa a memória
    const tags = await createMockServices().tags.list();
    expect(tags.some((t) => t.name === 'novatag')).toBe(true);
  });

  it('dado corrompido no armazenamento é ignorado e reseedado', async () => {
    storage.map.set(STORAGE_KEY, '{ isso nao e json');
    expect((await svc.accounts.list()).length).toBe(3);
    storage.map.set(STORAGE_KEY, JSON.stringify({ version: 0, data: {} }));
    configureMock({ latencyMs: 0, storage, today: () => TODAY });
    expect((await svc.accounts.list()).length).toBe(3);
  });

  it('resetMockData volta ao estado inicial', async () => {
    await svc.tags.create({ name: 'temporaria', color: '#112233' });
    resetMockData();
    expect((await svc.tags.list()).some((t) => t.name === 'temporaria')).toBe(false);
  });
});

describe('armazenamento', () => {
  it('relê o estado salvo a cada operação: escrita de outra aba não é apagada', async () => {
    await svc.accounts.list(); // semeia e guarda o estado "da aba A"
    // "aba B" grava uma conta nova direto no armazenamento compartilhado
    const persisted = JSON.parse(storage.map.get(STORAGE_KEY) ?? '{}') as { data: { accounts: object[] } };
    const [template] = persisted.data.accounts;
    persisted.data.accounts.push({ ...template, id: 'conta-da-aba-b', name: 'Criada na aba B' });
    storage.map.set(STORAGE_KEY, JSON.stringify(persisted));

    await svc.settings.update({ monthStartDay: 5 }); // aba A altera só uma configuração

    const accounts = await svc.accounts.list();
    expect(accounts.some((a) => a.id === 'conta-da-aba-b')).toBe(true);
    expect((await svc.settings.get()).monthStartDay).toBe(5);
  });

  it('falha ao gravar vira PersistenceError e nada muda', async () => {
    await svc.accounts.list();
    storage.failWrites = true;
    const before = (await svc.accounts.list()).length;
    await expect(
      svc.accounts.create({ name: 'Não cabe', type: 'cash', color: '#112233', icon: 'Wallet' }),
    ).rejects.toBeInstanceOf(PersistenceError);
    expect((await svc.accounts.list()).length).toBe(before);
  });

  it('se nem o seed cabe no armazenamento, leituras funcionam e gravações falham', async () => {
    storage.failWrites = true;
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    expect((await svc.accounts.list()).length).toBe(3);
    await expect(
      svc.accounts.create({ name: 'Não cabe', type: 'cash', color: '#112233', icon: 'Wallet' }),
    ).rejects.toBeInstanceOf(PersistenceError);
  });

  it('estado salvo com formato inválido é descartado e o seed é refeito', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    await svc.accounts.list();
    const persisted = JSON.parse(storage.map.get(STORAGE_KEY) ?? '{}') as { version: number; data: object };
    storage.map.set(
      STORAGE_KEY,
      JSON.stringify({ ...persisted, data: { ...persisted.data, transactions: [null], settings: null } }),
    );
    configureMock({ latencyMs: 0, storage, today: () => TODAY }); // "recarrega"
    expect((await svc.accounts.list()).length).toBe(3);
    const overview = await svc.reports.monthOverview('2026-12'); // antes: TypeError ao ler date de null
    expect(overview.month).toBe('2026-12');
    expect(appDataSchema.safeParse(readState()).success).toBe(true);
    expect(warn).toHaveBeenCalled();
  });

  it('dado v1 (sem invoiceMonth, parcela de 0 centavos) é migrado: nada vai para o backup e só o registro ruim cai', async () => {
    await svc.accounts.list();
    const saved = JSON.parse(storage.map.get(STORAGE_KEY) ?? '{}') as {
      data: {
        transactions: { id: string; cardId?: string; paymentMethod: string; invoiceMonth?: string; amount: number }[];
      };
    };
    const txs = saved.data.transactions;
    const credit = txs.find((t) => t.paymentMethod === 'credit' && t.invoiceMonth !== undefined);
    const stamped = credit?.invoiceMonth;
    if (credit) delete credit.invoiceMonth;
    txs.push({ ...(credit as object), id: 'zero', amount: 0 } as (typeof txs)[number]);
    storage.map.set(STORAGE_KEY, JSON.stringify({ version: 1, data: saved.data }));
    configureMock({ latencyMs: 0, storage, today: () => TODAY });

    const state = readState();
    expect(state.transactions.some((t) => t.id === 'zero')).toBe(false);
    expect(state.transactions.find((t) => t.id === credit?.id)?.invoiceMonth).toBe(stamped);
    expect(state.transactions).toHaveLength(txs.length - 1);
    expect(storage.map.has(`${STORAGE_KEY}-corrompido`)).toBe(false);
    expect((JSON.parse(storage.map.get(STORAGE_KEY) ?? '{}') as { version: number }).version).toBe(2);
  });

  it('estado inválido tem o texto original guardado em outra chave antes do seed', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const bad = JSON.stringify({ version: 2, data: { transactions: [null] } });
    storage.map.set(STORAGE_KEY, bad);
    configureMock({ latencyMs: 0, storage, today: () => TODAY });
    expect((await svc.accounts.list()).length).toBe(3);
    expect(storage.map.get(`${STORAGE_KEY}-corrompido`)).toBe(bad);
  });

  it('estado salvo por versão mais nova do app não é descartado nem semeado por cima', async () => {
    const newer = JSON.stringify({ version: 3, data: { futuro: true } });
    storage.map.set(STORAGE_KEY, newer);
    configureMock({ latencyMs: 0, storage, today: () => TODAY });
    await expect(svc.accounts.list()).rejects.toThrow('versão mais nova');
    expect(storage.map.get(STORAGE_KEY)).toBe(newer);
    expect(storage.map.has(`${STORAGE_KEY}-corrompido`)).toBe(false);
  });

  it('subscribeToExternalChanges avisa só quando a chave dos dados muda em outra aba', () => {
    const target = new EventTarget();
    vi.stubGlobal('window', target);
    const listener = vi.fn();
    const stop = subscribeToExternalChanges(listener);
    const storageEvent = (key: string | null) => Object.assign(new Event('storage'), { key });

    target.dispatchEvent(storageEvent('outra-chave'));
    expect(listener).not.toHaveBeenCalled();
    target.dispatchEvent(storageEvent(STORAGE_KEY));
    target.dispatchEvent(storageEvent(null)); // storage.clear()
    expect(listener).toHaveBeenCalledTimes(2);

    stop();
    target.dispatchEvent(storageEvent(STORAGE_KEY));
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('resetMockData e configureMock ficam fora do ponto público de serviços', async () => {
    const publicApi = await import('../index');
    expect('resetMockData' in publicApi).toBe(false);
    expect('configureMock' in publicApi).toBe(false);
    const dev = await import('../dev');
    expect(typeof dev.resetMockData).toBe('function');
    expect(typeof dev.configureMock).toBe('function');
  });

  it('createMany grava todas as ocorrências numa única escrita', async () => {
    await svc.accounts.list(); // semeia
    const writes = storage.writes;
    const input: TransactionInput = {
      kind: 'fixed',
      amount: 10_000,
      date: '2026-12-20',
      description: 'Assinatura',
      categoryId: CAT.assinaturas,
      paymentMethod: 'pix',
      accountId: ACC.checking,
      status: 'pending',
    };
    await svc.transactions.createMany([input, { ...input, date: '2027-01-20' }]);
    expect(storage.writes - writes).toBe(1);
  });
});
