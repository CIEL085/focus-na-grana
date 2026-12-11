/**
 * Etapa 4 (revisão do Codex): lançamento em lote, pagamento de fatura com valor confirmado, transferência futura e
 * limpar a conta de um lançamento. Cada teste falharia sem a correção correspondente.
 */
import { beforeEach, describe, expect, it } from 'vitest';

import { CAT } from '@/mocks/catalog';
import { ACC, CARD } from '@/mocks/generator';
import type { TransactionInput } from '@/types/schemas';

import { ValidationError } from '../errors';
import { createMockServices } from './index';
import { configureMock, readState, type StorageLike } from './store';

const TODAY = '2026-12-10';

function memoryStorage(): StorageLike & { writes: number } {
  const map = new Map<string, string>();
  const storage = {
    writes: 0,
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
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

const pending: TransactionInput = {
  kind: 'fixed',
  amount: 10_000,
  date: '2026-12-20',
  description: 'Assinatura',
  categoryId: CAT.assinaturas,
  paymentMethod: 'pix',
  accountId: ACC.checking,
  status: 'pending',
};

describe('createMany (recorrência em lote)', () => {
  it('grava todas as ocorrências numa única escrita', async () => {
    await svc.accounts.list(); // semeia
    const before = readState().transactions.length;
    const writes = storage.writes;
    const created = await svc.transactions.createMany([pending, { ...pending, date: '2027-01-20' }]);
    expect(created.map((t) => t.date)).toEqual(['2026-12-20', '2027-01-20']);
    expect(readState().transactions.length).toBe(before + 2);
    expect(storage.writes - writes).toBe(1);
  });

  it('se uma ocorrência é inválida, nenhuma é gravada (reenviar não duplica)', async () => {
    await svc.accounts.list();
    const before = readState().transactions.length;
    await expect(
      svc.transactions.createMany([pending, { ...pending, date: '2027-01-20', categoryId: 'nao-existe' }]),
    ).rejects.toBeInstanceOf(ValidationError);
    expect(readState().transactions.length).toBe(before);
  });
});

describe('payInvoice com o valor confirmado', () => {
  it('recusa se o total mudou desde a confirmação e não paga nada', async () => {
    const invoice = await svc.cards.getInvoice(CARD.nuvem, '2026-12');
    const args = { cardId: CARD.nuvem, invoiceMonth: '2026-12', accountId: ACC.checking };
    const error = await svc.cards
      .payInvoice({ ...args, expectedAmount: invoice.total - 5_000 })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ValidationError);
    expect((error as ValidationError).issues[0]?.path).toBe('expectedAmount');
    expect((await svc.cards.getInvoice(CARD.nuvem, '2026-12')).status).not.toBe('paid');

    const payment = await svc.cards.payInvoice({ ...args, expectedAmount: invoice.total });
    expect(payment.amount).toBe(invoice.total);
  });
});

describe('transferência', () => {
  it('data futura é recusada (não mexe no saldo de hoje)', async () => {
    const error = await svc.accounts
      .transfer({ fromAccountId: ACC.checking, toAccountId: ACC.savings, amount: 50_000, date: '2026-12-11' })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ValidationError);
    expect((error as ValidationError).issues[0]?.path).toBe('date');
    expect(await svc.accounts.listTransfers()).not.toContainEqual(expect.objectContaining({ date: '2026-12-11' }));
  });
});

describe('update com accountId null', () => {
  it('"Escolho quando pagar" tira a conta do lançamento pendente', async () => {
    const [tx] = await svc.transactions.create(pending);
    if (!tx) throw new Error('sem lançamento');
    const updated = await svc.transactions.update(tx.id, { accountId: null });
    expect(updated.accountId).toBeUndefined();
    expect('accountId' in (readState().transactions.find((t) => t.id === tx.id) ?? {})).toBe(false);
  });

  it('pago → pendente e sem conta no mesmo salvamento', async () => {
    const [tx] = await svc.transactions.create({ ...pending, date: TODAY, status: 'paid' });
    if (!tx) throw new Error('sem lançamento');
    const updated = await svc.transactions.update(tx.id, { status: 'pending', accountId: null });
    expect(updated.status).toBe('pending');
    expect(updated.accountId).toBeUndefined();
  });

  it('pago continua exigindo conta', async () => {
    const [tx] = await svc.transactions.create({ ...pending, date: TODAY, status: 'paid' });
    if (!tx) throw new Error('sem lançamento');
    await expect(svc.transactions.update(tx.id, { accountId: null })).rejects.toBeInstanceOf(ValidationError);
  });
});
