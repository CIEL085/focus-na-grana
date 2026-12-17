/** `data.importAppData`: grava um `AppData` inteiro numa conta vazia (RPC `import_app_data` no Supabase). */
import { expect, it } from 'vitest';

import { walletTotal } from '@/lib/balances';
import { generateMockData } from '@/mocks/generator';
import type { AppData } from '@/types/entities';

import { ConflictError, ValidationError } from '../errors';
import { contractDescribe as describe, CONTRACT_TODAY as TODAY, resetSubject, svc } from './runtime';

const IMPORT_CONFLICT = 'Sua conta já tem dados. A importação só funciona numa conta vazia.';

const ids = (items: { id: string }[]) => items.map((i) => i.id).sort();

describe('importar dados (importAppData)', () => {
  it('grava tudo numa conta vazia e o que sai no exportAll é o que entrou', async () => {
    await resetSubject('empty');
    expect(await svc.accounts.list()).toEqual([]);
    const seed = generateMockData({ today: TODAY });

    await svc.data.importAppData(seed);

    const saved = await svc.data.exportAll();
    for (const key of [
      'accounts',
      'cards',
      'transactions',
      'debts',
      'investments',
      'goals',
      'goalContributions',
      'transfers',
      'balanceAdjustments',
      'invoicePayments',
    ] as const satisfies (keyof AppData)[]) {
      expect(ids(saved[key]), key).toEqual(ids(seed[key]));
    }
    expect((await svc.accounts.getWallet()).total).toBe(walletTotal(seed.accounts, seed));
  });

  it('dados inválidos são recusados com ValidationError e nada é gravado', async () => {
    await resetSubject('empty');
    const seed = generateMockData({ today: TODAY });
    const [first] = seed.accounts;
    const broken = { ...seed, accounts: [{ ...first, type: 'nao-existe' }] } as unknown as AppData;
    await expect(svc.data.importAppData(broken)).rejects.toBeInstanceOf(ValidationError);
    await expect(
      svc.data.importAppData({ ...seed, transactions: [null] } as unknown as AppData),
    ).rejects.toBeInstanceOf(ValidationError);
    expect(await svc.accounts.list()).toEqual([]);
    expect(await svc.transactions.list()).toEqual([]);
  });

  it('conta que já tem dados recusa com ConflictError e não altera nada', async () => {
    const before = await svc.data.exportAll(); // seed
    const error = await svc.data.importAppData(generateMockData({ today: TODAY })).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ConflictError);
    expect((error as ConflictError).message).toBe(IMPORT_CONFLICT);
    const after = await svc.data.exportAll();
    expect(ids(after.transactions)).toEqual(ids(before.transactions));
    expect(ids(after.accounts)).toEqual(ids(before.accounts));
  });

  it('só uma conta cadastrada (sem lançamentos) já conta como "com dados"', async () => {
    await resetSubject('empty');
    await svc.accounts.create({ name: 'Conta nova', type: 'checking', color: '#112233', icon: 'Landmark' });
    await expect(svc.data.importAppData(generateMockData({ today: TODAY }))).rejects.toBeInstanceOf(ConflictError);
  });

  it('dados inválidos numa conta com dados: a validação vem antes (ValidationError)', async () => {
    const seed = generateMockData({ today: TODAY });
    await expect(svc.data.importAppData({ ...seed, settings: null } as unknown as AppData)).rejects.toBeInstanceOf(
      ValidationError,
    );
  });
});
