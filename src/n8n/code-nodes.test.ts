/**
 * Roda de verdade o JavaScript dos nós Code (como está dentro dos JSON de `n8n/`), com um `$` de mentira,
 * para pegar erro de sintaxe ou de ligação entre nós que os testes das libs não pegam.
 */
import { describe, expect, it } from 'vitest';

import { fakeBuffer } from './fake-buffer';

interface Item {
  json: Record<string, unknown>;
  pairedItem?: { item: number };
}
interface Wf {
  name: string;
  nodes: { name: string; parameters: { jsCode?: string } }[];
}

const raw = import.meta.glob<string>('../../n8n/*.json', { query: '?raw', import: 'default', eager: true });
const workflows = Object.values(raw).map((t) => JSON.parse(t) as Wf);

type RunFn = (this: unknown, ...args: unknown[]) => Promise<unknown>;
const AsyncFunction = async function () {
  await Promise.resolve();
}.constructor as unknown as new (...a: string[]) => RunFn;

interface Env {
  input: Item[];
  /** Saídas dos outros nós, por nome. */
  nodes?: Record<string, Item[]>;
  /** Para `runOnceForEachItem`: índice do item atual. */
  index?: number;
  buffers?: ReturnType<typeof fakeBuffer>[];
}

async function runNode(workflowName: string, nodeName: string, env: Env): Promise<Item[]> {
  const node = workflows.find((w) => w.name.endsWith(workflowName))?.nodes.find((n) => n.name === nodeName);
  if (!node?.parameters.jsCode) throw new Error(`nó ${nodeName} não encontrado`);
  const index = env.index ?? 0;
  const ref = (name: string) => {
    const items = env.nodes?.[name] ?? [];
    return { all: () => items, first: () => items[0], item: items[index] };
  };
  const helpers = {
    getBinaryDataBuffer: (i: number) => {
      const buffer = env.buffers?.[i];
      return buffer ? Promise.resolve(buffer) : Promise.reject(new Error('sem binário'));
    },
  };
  const fn = new AsyncFunction('$input', '$', '$itemIndex', node.parameters.jsCode);
  const out = await fn.call({ helpers }, { all: () => env.input, first: () => env.input[0] }, ref, index);
  return (Array.isArray(out) ? out : [out]) as Item[];
}

describe('nós Code dos workflows', () => {
  it('Alertas: só quem está na janela do horário e tem canal', async () => {
    const base = {
      alerts_enabled: true,
      email_enabled: true,
      telegram_enabled: false,
      alert_hour: 8,
      timezone: 'America/Sao_Paulo',
    };
    const out = await runNode('Alertas de vencimento', 'Quem está na hora', {
      input: [
        { json: { ...base, user_id: 'u1' } },
        { json: { ...base, user_id: 'u2', alert_hour: 20 } },
        { json: { ...base, user_id: 'u3', alerts_enabled: false } },
        { json: { ...base, user_id: 'u4', email_enabled: false } },
        { json: { ...base, user_id: 'u5', email_enabled: false, telegram_enabled: true, telegram_chat_id: '123' } },
      ],
    });
    // O horário real da máquina decide u1/u5; o que não pode mudar é a regra dos demais.
    const ids = out.map((i) => i.json.user_id);
    expect(ids).not.toContain('u3');
    expect(ids).not.toContain('u4');
    for (const i of out) expect(i.json.today).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('Alertas: monta uma mensagem por canal e ignora quem não tem item', async () => {
    const people: Item[] = [
      {
        json: {
          user_id: 'u1',
          email: 'a@exemplo.com',
          email_enabled: true,
          telegram_enabled: true,
          telegram_chat_id: '111',
        },
      },
      { json: { user_id: 'u2', email: 'b@exemplo.com', email_enabled: true, telegram_enabled: false } },
    ];
    const items = [{ label: 'Aluguel', due_date: '2026-12-17', amount: 100_000, days_left: 0 }];
    const out = await runNode('Alertas de vencimento', 'Montar mensagens', {
      input: [
        { json: { user_id: 'u1', today: '2026-12-17', count: 1, total: 100_000, items } },
        { json: { user_id: 'u2', today: '2026-12-17', count: 0, total: 0, items: [] } },
      ],
      nodes: { 'Quem está na hora': people },
    });
    expect(out.map((i) => [i.json.user_id, i.json.channel, i.json.to, i.json.dedupe_key])).toEqual([
      ['u1', 'email', 'a@exemplo.com', 'due-digest:2026-12-17'],
      ['u1', 'telegram', '111', 'due-digest:2026-12-17'],
    ]);
    expect(String(out[0]?.json.body)).toContain('Aluguel');
  });

  it('Dicas: período de 30 dias, semana ISO, e pula quem já tem dicas da semana', async () => {
    const targets = await runNode('Dicas do Fox por IA', 'Quem ligou as dicas', {
      input: [
        { json: { user_id: 'u1', ai_tips_enabled: true, timezone: 'America/Sao_Paulo' } },
        { json: { user_id: 'u2', ai_tips_enabled: false, timezone: 'America/Sao_Paulo' } },
      ],
    });
    expect(targets).toHaveLength(1);
    expect(targets[0]?.json).toMatchObject({ user_id: 'u1', week: expect.stringMatching(/^\d{4}-W\d{2}$/) as string });

    const totals = {
      user_id: 'u1',
      from: '2026-11-18',
      to: '2026-12-17',
      income_total: 0,
      expense_total: 1000,
      categories: [{ name: 'Mercado', kind: 'expense', total: 1000 }],
    };
    const requests = await runNode('Dicas do Fox por IA', 'Montar pedido', {
      input: [
        { json: totals },
        { json: { ...totals, user_id: 'u2', has_tips_for_week: true } },
        { json: { ...totals, user_id: 'u3', expense_total: 0 } },
      ],
      nodes: { 'Quem ligou as dicas': [{ json: { user_id: 'u1', week: '2026-W51' } }] },
    });
    expect(requests).toHaveLength(1);
    expect(requests[0]?.json).toMatchObject({
      user_id: 'u1',
      week: '2026-W51',
      request: { model: 'claude-haiku-5-5' },
    });
  });

  it('Dicas: valida a resposta da IA e prepara as linhas de fox_messages', async () => {
    const tips = Array.from({ length: 3 }, (_, i) => ({
      title: `Dica ${i}`,
      body: 'Mercado pesou no mês.',
      mood: 'happy',
    }));
    const out = await runNode('Dicas do Fox por IA', 'Validar dicas', {
      input: [
        { json: { content: [{ type: 'text', text: JSON.stringify({ tips }) }] } },
        { json: { error: { message: 'falhou' } } },
      ],
      nodes: {
        'Montar pedido': [{ json: { user_id: 'u1', week: '2026-W51' } }, { json: { user_id: 'u2', week: '2026-W51' } }],
      },
    });
    expect(out).toHaveLength(1);
    const rows = out[0]?.json.rows as Record<string, unknown>[];
    expect(rows).toHaveLength(3);
    expect(rows[2]).toMatchObject({
      user_id: 'u1',
      week: '2026-W51',
      position: 3,
      mascot_state: 'happy',
      model: 'claude-haiku-5-5',
    });
  });

  it('Importação: lê CSV baixado, e dá mensagem amigável quando falha', async () => {
    const job = { id: 'job-1', kind: 'csv' };
    const ok = await runNode('Importação de extrato', 'Ler extrato', {
      input: [{ json: {} }],
      nodes: { 'Reservar importações': [{ json: job }] },
      buffers: [fakeBuffer('Data;Descrição;Valor\n01/12/2026;Mercado;-10,50', 'latin1')],
    });
    expect(ok[0]?.json).toEqual({
      job_id: 'job-1',
      ok: true,
      rows: [{ date: '2026-12-01', description: 'Mercado', amount: -1050, external_id: null }],
    });

    const bad = await runNode('Importação de extrato', 'Ler extrato', {
      input: [{ json: {} }],
      nodes: { 'Reservar importações': [{ json: job }] },
      buffers: [fakeBuffer('isso não é um extrato')],
    });
    expect(bad[0]?.json).toMatchObject({
      job_id: 'job-1',
      ok: false,
      message: expect.stringContaining('colunas de data e valor') as string,
    });

    const missing = await runNode('Importação de extrato', 'Ler extrato', {
      input: [{ json: {} }],
      nodes: { 'Reservar importações': [{ json: job }] },
    });
    expect(missing[0]?.json).toMatchObject({
      ok: false,
      message: expect.stringContaining('Não consegui ler') as string,
    });
  });

  it('Rentabilidade: calcula só o que ainda não rendeu na data da taxa', async () => {
    const out = await runNode('Rentabilidade', 'Calcular rendimento', {
      input: [
        { json: { id: 'a', current_amount: 100_000, yield_index: 'cdi', yield_rate: 100, yield_updated_at: null } },
        {
          json: {
            id: 'b',
            current_amount: 100_000,
            yield_index: 'selic',
            yield_rate: 100,
            yield_updated_at: '2026-12-15',
          },
        },
      ],
      nodes: {
        'Taxa CDI': [{ json: { data: '15/12/2026', valor: '0.055131' } }],
        'Taxa Selic': [{ json: { data: '15/12/2026', valor: '0.055131' } }],
      },
    });
    expect(out[0]?.json).toEqual({ updates: [{ id: 'a', current_amount: 100_055, date: '2026-12-15' }] });
  });
});
