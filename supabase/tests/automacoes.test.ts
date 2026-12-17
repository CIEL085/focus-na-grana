/**
 * Testes de banco das automações (Etapa 7): RLS das tabelas novas com duas contas, políticas do Storage,
 * `service_role` x `authenticated` nas funções do N8N e as regras de cada função.
 *
 * Usa o harness do agente `banco` (`./pglite`). Só roda depois que as duas branches estiverem juntas
 * (as migrations 2026121720xxxx dependem das 2026121710xxxx): `npm run test:sql`.
 */
import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { asAnon, asService, asUser, createTestDb, createUser, one, rows, sqlError } from './pglite';

interface Person {
  id: string;
  account: string;
  card: string;
  food: string;
  salary: string;
}

let db: PGlite;
let a: Person;
let b: Person;

/** Pessoa com conta, cartão (fecha dia 25, vence dia 5 do mês seguinte) e as categorias padrão do cadastro. */
async function createPerson(name: string): Promise<Person> {
  const id = await createUser(db, { displayName: name });
  return asUser(db, id, async (q) => ({
    id,
    account: (
      await one<{ id: string }>(
        q,
        `insert into public.accounts (name, type, color, icon, initial_balance)
         values ('Conta corrente', 'checking', '#112233', 'Landmark', 100000) returning id`,
      )
    ).id,
    card: (
      await one<{ id: string }>(
        q,
        `insert into public.cards (nickname, bank, brand, last4, credit_limit, closing_day, due_day, texture)
         values ('Cartão Aurora', 'Banco Exemplo', 'visa', '1234', 500000, 25, 5, 'black') returning id`,
      )
    ).id,
    food: (await one<{ id: string }>(q, `select id from public.categories where name = 'Alimentação'`)).id,
    salary: (await one<{ id: string }>(q, `select id from public.categories where name = 'Salário'`)).id,
  }));
}

beforeAll(async () => {
  db = await createTestDb();
  a = await createPerson('Ana Exemplo');
  b = await createPerson('Bruno Exemplo');
});

afterAll(async () => {
  await db.close();
});

/** Erro de RLS ou de privilégio (os dois dão 42501). */
const DENIED = '42501';

describe('notification_settings', () => {
  it('cada pessoa enxerga e altera só a sua linha', async () => {
    await asUser(db, a.id, (q) => q.query('insert into public.notification_settings (alert_hour) values (7)'));
    await asUser(db, b.id, (q) => q.query('insert into public.notification_settings default values'));

    expect(
      await asUser(db, a.id, (q) => rows(q, 'select user_id, alert_hour from public.notification_settings')),
    ).toEqual([{ user_id: a.id, alert_hour: 7 }]);
    // B tenta mexer na linha de A: nenhuma linha é afetada.
    const updated = await asUser(db, b.id, (q) =>
      q.query('update public.notification_settings set alert_hour = 1 where user_id = $1', [a.id]),
    );
    expect(updated.affectedRows).toBe(0);
    const stored = await one<{ alert_hour: number }>(
      db,
      'select alert_hour from public.notification_settings where user_id = $1',
      [a.id],
    );
    expect(stored.alert_hour).toBe(7);
  });

  it('não deixa gravar linha em nome de outra pessoa', async () => {
    const error = await sqlError(
      asUser(db, b.id, (q) => q.query('insert into public.notification_settings (user_id) values ($1)', [a.id])),
    );
    expect(error.code).toBe(DENIED);
  });

  it('valida horário, antecedência, chat id e Telegram sem chat', async () => {
    await asUser(db, a.id, async (q) => {
      expect((await sqlError(q.query('update public.notification_settings set alert_hour = 24'))).code).toBe('23514');
      expect((await sqlError(q.query('update public.notification_settings set lead_days = 31'))).code).toBe('23514');
      expect((await sqlError(q.query("update public.notification_settings set telegram_chat_id = 'abc'"))).code).toBe(
        '23514',
      );
      expect((await sqlError(q.query('update public.notification_settings set telegram_enabled = true'))).code).toBe(
        '23514',
      );
      await q.query("update public.notification_settings set telegram_chat_id = '-100123', telegram_enabled = true");
    });
  });

  it('visitante sem login não enxerga nada nem grava', async () => {
    // Visitante não tem privilégio nenhum nas tabelas (revisão de segurança): nem chega na RLS.
    expect((await sqlError(asAnon(db, (q) => rows(q, 'select * from public.notification_settings')))).code).toBe(
      DENIED,
    );
    const insert = asAnon(db, (q) => q.query('insert into public.notification_settings (user_id) values ($1)', [a.id]));
    expect((await sqlError(insert)).code).toBe(DENIED);
  });
});

describe('notifications e fox_messages (só o N8N escreve)', () => {
  it('a pessoa lê o próprio histórico, mas não grava, não apaga nem lê o dos outros', async () => {
    await asService(db, (q) =>
      q.query(
        `insert into public.notifications (user_id, kind, channel, dedupe_key, title, body)
         values ($1, 'due_alert', 'email', 'due-digest:2026-12-17', 't', 'b'),
                ($2, 'due_alert', 'email', 'due-digest:2026-12-17', 't', 'b')`,
        [a.id, b.id],
      ),
    );
    expect(await asUser(db, a.id, (q) => rows(q, 'select user_id from public.notifications'))).toEqual([
      { user_id: a.id },
    ]);
    const insert = await sqlError(
      asUser(db, a.id, (q) =>
        q.query(
          `insert into public.notifications (kind, channel, dedupe_key, title, body) values ('due_alert', 'email', 'x', 't', 'b')`,
        ),
      ),
    );
    expect(insert.code).toBe(DENIED);
    expect((await sqlError(asUser(db, a.id, (q) => q.query('delete from public.notifications')))).code).toBe(DENIED);
  });

  it('o mesmo alerta (pessoa, canal, chave) não entra duas vezes', async () => {
    const error = await sqlError(
      asService(db, (q) =>
        q.query(
          `insert into public.notifications (user_id, kind, channel, dedupe_key, title, body)
           values ($1, 'due_alert', 'email', 'due-digest:2026-12-17', 't', 'b')`,
          [a.id],
        ),
      ),
    );
    expect(error.code).toBe('23505');
  });

  it('fox_messages: a pessoa só marca como lida; título e corpo são da IA', async () => {
    await asService(db, (q) =>
      q.query(
        `insert into public.fox_messages (user_id, week, position, title, body) values
         ($1, '2026-W51', 1, 'Dica A', 'Corpo A'), ($2, '2026-W51', 1, 'Dica B', 'Corpo B')`,
        [a.id, b.id],
      ),
    );
    expect(await asUser(db, a.id, (q) => rows(q, 'select title from public.fox_messages'))).toEqual([
      { title: 'Dica A' },
    ]);
    await asUser(db, a.id, (q) => q.query('update public.fox_messages set read_at = now()'));
    expect(
      (await sqlError(asUser(db, a.id, (q) => q.query("update public.fox_messages set title = 'Outra'")))).code,
    ).toBe(DENIED);
    const insert = await sqlError(
      asUser(db, a.id, (q) =>
        q.query("insert into public.fox_messages (week, position, title, body) values ('2026-W51', 2, 'x', 'y')"),
      ),
    );
    expect(insert.code).toBe(DENIED);
  });

  it('fox_messages: uma dica por posição e semana, e a semana tem formato válido', async () => {
    const dup = sqlError(
      asService(db, (q) =>
        q.query(
          "insert into public.fox_messages (user_id, week, position, title, body) values ($1, '2026-W51', 1, 'x', 'y')",
          [a.id],
        ),
      ),
    );
    expect((await dup).code).toBe('23505');
    const badWeek = sqlError(
      asService(db, (q) =>
        q.query(
          "insert into public.fox_messages (user_id, week, position, title, body) values ($1, '2026-51', 2, 'x', 'y')",
          [a.id],
        ),
      ),
    );
    expect((await badWeek).code).toBe('23514');
  });
});

describe('import_jobs e import_rows', () => {
  let jobA: string;
  /** O N8N só reserva job cujo arquivo existe no bucket (revisão de segurança). */
  const putFile = (path: string, owner: string) =>
    db.query("insert into storage.objects (bucket_id, name, owner) values ('extratos', $1, $2)", [path, owner]);
  const insertJob = (userId: string, path: string) =>
    asUser(db, userId, (q) =>
      one<{ id: string }>(q, "insert into public.import_jobs (kind, storage_path) values ('csv', $1) returning id", [
        path,
      ]),
    );

  it('só nasce pendente e dentro da própria pasta', async () => {
    jobA = (await insertJob(a.id, `${a.id}/fila-1.csv`)).id;
    await putFile(`${a.id}/fila-1.csv`, a.id);
    // Caminho que sairia do bucket na URL do N8N (`..`, query) é recusado pelo banco.
    expect((await sqlError(insertJob(a.id, `${a.id}/../../rest/v1/transactions.csv`))).code).toBe('23514');
    expect((await sqlError(insertJob(a.id, `${a.id}/x.csv?select=*`))).code).toBe('23514');
    expect((await sqlError(insertJob(a.id, `${b.id}/extrato.csv`))).code).toBe('23514');
    expect((await sqlError(insertJob(a.id, 'sem-pasta.csv'))).code).toBe('23514');
    const ready = await sqlError(
      asUser(db, a.id, (q) =>
        q.query("insert into public.import_jobs (kind, storage_path, status) values ('csv', $1, 'ready')", [
          `${a.id}/x.csv`,
        ]),
      ),
    );
    expect(ready.code).toBe(DENIED);
  });

  it('a conta de destino tem de ser da própria pessoa (FK composta)', async () => {
    const error = await sqlError(
      asUser(db, a.id, (q) =>
        q.query("insert into public.import_jobs (kind, storage_path, account_id) values ('csv', $1, $2)", [
          `${a.id}/y.csv`,
          b.account,
        ]),
      ),
    );
    expect(error.code).toBe('23503');
    await asUser(db, a.id, (q) =>
      q.query("insert into public.import_jobs (kind, storage_path, account_id) values ('ofx', $1, $2)", [
        `${a.id}/ok.ofx`,
        a.account,
      ]),
    );
  });

  it('outra pessoa não vê, não altera e não apaga o job', async () => {
    expect(await asUser(db, b.id, (q) => rows(q, 'select id from public.import_jobs where id = $1', [jobA]))).toEqual(
      [],
    );
    const update = await asUser(db, b.id, (q) =>
      q.query("update public.import_jobs set status = 'confirmed' where id = $1", [jobA]),
    );
    expect(update.affectedRows).toBe(0);
    expect(
      (await asUser(db, b.id, (q) => q.query('delete from public.import_jobs where id = $1', [jobA]))).affectedRows,
    ).toBe(0);
  });

  it('a pessoa só mexe no status e só para pending/confirmed', async () => {
    const toReady = asUser(db, a.id, (q) =>
      q.query("update public.import_jobs set status = 'ready' where id = $1", [jobA]),
    );
    expect((await sqlError(toReady)).code).toBe('P0C01');
    const newPath = asUser(db, a.id, (q) =>
      q.query('update public.import_jobs set storage_path = $2 where id = $1', [jobA, `${a.id}/z.csv`]),
    );
    expect((await sqlError(newPath)).code).toBe(DENIED);
    await asUser(db, a.id, (q) => q.query("update public.import_jobs set status = 'pending' where id = $1", [jobA]));
  });

  describe('fluxo do N8N', () => {
    let rowIds: string[];

    it('reserva atômica: a segunda chamada não pega o mesmo job', async () => {
      const first = await asService(db, (q) =>
        rows<{ id: string }>(q, 'select * from public.n8n_claim_import_jobs(10)'),
      );
      expect(first.map((r) => r.id)).toContain(jobA);
      expect(await asService(db, (q) => rows(q, 'select * from public.n8n_claim_import_jobs(10)'))).toEqual([]);
      const job = await one<{ status: string }>(db, 'select status from public.import_jobs where id = $1', [jobA]);
      expect(job.status).toBe('processing');
    });

    it('um job parado em processing há mais de 15 minutos volta para a fila', async () => {
      await db.query("update public.import_jobs set claimed_at = now() - interval '20 minutes' where id = $1", [jobA]);
      const again = await asService(db, (q) =>
        rows<{ id: string }>(q, 'select * from public.n8n_claim_import_jobs(10)'),
      );
      expect(again.map((r) => r.id)).toEqual([jobA]);
    });

    it('grava as linhas, sugere categoria pelo histórico e põe o job em ready', async () => {
      // Histórico: "Mercado Exemplo" já foi lançado como Alimentação.
      await asUser(db, a.id, (q) =>
        q.query(
          `insert into public.transactions (kind, amount, date, description, category_id, payment_method, account_id, status)
           values ('variable', 4590, '2026-11-01', 'Mercado Exemplo', $1, 'pix', $2, 'paid')`,
          [a.food, a.account],
        ),
      );
      const payload = [
        { date: '2026-12-01', description: ' mercado exemplo ', amount: -5000, external_id: 'f1' },
        { date: '2026-12-02', description: 'Mercado Exemplo', amount: 5000 },
        { date: '2026-12-03', description: 'Algo novo', amount: -100 },
      ];
      const saved = await asService(db, (q) =>
        one<{ n: number }>(q, 'select public.n8n_save_import_rows($1, $2::jsonb) as n', [
          jobA,
          JSON.stringify(payload),
        ]),
      );
      expect(saved.n).toBe(3);
      const job = await one(db, 'select status, rows_count from public.import_jobs where id = $1', [jobA]);
      expect(job).toEqual({ status: 'ready', rows_count: 3 });

      const list = await asUser(db, a.id, (q) =>
        rows<{
          id: string;
          description: string;
          amount: number;
          category_id: string | null;
          external_id: string | null;
          selected: boolean;
        }>(
          q,
          'select id, description, amount::int as amount, category_id, external_id, selected from public.import_rows order by position',
        ),
      );
      rowIds = list.map((r) => r.id);
      expect(list.map((r) => [r.description, r.amount, r.category_id, r.external_id, r.selected])).toEqual([
        ['mercado exemplo', -5000, a.food, 'f1', true], // saída com o mesmo texto: categoria de despesa do histórico
        ['Mercado Exemplo', 5000, null, null, true], // entrada: não herda categoria de despesa
        ['Algo novo', -100, null, null, true],
      ]);
    });

    it('não grava linhas em job que não está em processamento', async () => {
      const error = await sqlError(
        asService(db, (q) => q.query("select public.n8n_save_import_rows($1, '[{}]'::jsonb)", [jobA])),
      );
      expect(error.code).toBe('P0C01');
    });

    it('a pessoa revisa: ajusta categoria/descrição/selected, mas não data nem valor', async () => {
      await asUser(db, a.id, (q) =>
        q.query('update public.import_rows set selected = false, category_id = $2, description = $3 where id = $1', [
          rowIds[2],
          a.food,
          'Ajustada',
        ]),
      );
      const amount = asUser(db, a.id, (q) =>
        q.query('update public.import_rows set amount = 1 where id = $1', [rowIds[0]]),
      );
      expect((await sqlError(amount)).code).toBe(DENIED);
      const foreign = asUser(db, a.id, (q) =>
        q.query('update public.import_rows set category_id = $2 where id = $1', [rowIds[0], b.food]),
      );
      expect((await sqlError(foreign)).code).toBe('23503');
      const insert = asUser(db, a.id, (q) =>
        q.query(
          "insert into public.import_rows (job_id, position, date, description, amount) values ($1, 9, '2026-12-01', 'x', 1)",
          [jobA],
        ),
      );
      expect((await sqlError(insert)).code).toBe(DENIED);
    });

    it('outra pessoa não enxerga nem mexe nas linhas', async () => {
      expect(await asUser(db, b.id, (q) => rows(q, 'select id from public.import_rows'))).toEqual([]);
      expect(
        (await asUser(db, b.id, (q) => q.query('update public.import_rows set selected = false'))).affectedRows,
      ).toBe(0);
      expect((await asUser(db, b.id, (q) => q.query('delete from public.import_rows'))).affectedRows).toBe(0);
    });

    it('erro de leitura: marca error, a pessoa pede nova tentativa e a fila pega de novo', async () => {
      const job = (await insertJob(a.id, `${a.id}/quebrado.csv`)).id;
      await putFile(`${a.id}/quebrado.csv`, a.id);
      await asService(db, (q) => q.query('select * from public.n8n_claim_import_jobs(10)'));
      await asService(db, (q) =>
        q.query('select public.n8n_fail_import_job($1, $2)', [job, 'Não consegui ler este arquivo.']),
      );
      expect(await one(db, 'select status, error_message from public.import_jobs where id = $1', [job])).toEqual({
        status: 'error',
        error_message: 'Não consegui ler este arquivo.',
      });
      await asUser(db, a.id, (q) => q.query("update public.import_jobs set status = 'pending' where id = $1", [job]));
      const again = await asService(db, (q) =>
        rows<{ id: string }>(q, 'select * from public.n8n_claim_import_jobs(10)'),
      );
      expect(again.map((r) => r.id)).toEqual([job]);
      // Os arquivos da fila saem do bucket para não atrapalhar os testes de Storage abaixo.
      await db.query('delete from storage.objects where name in ($1, $2)', [
        `${a.id}/fila-1.csv`,
        `${a.id}/quebrado.csv`,
      ]);
    });
  });
});

describe('Storage: bucket extratos', () => {
  const upload = (userId: string, name: string) =>
    asUser(db, userId, (q) => q.query("insert into storage.objects (bucket_id, name) values ('extratos', $1)", [name]));

  it('é privado, tem limite de tamanho e só aceita csv/ofx/txt', async () => {
    const bucket = await one<{ public: boolean; file_size_limit: number; allowed_mime_types: string[] }>(
      db,
      "select public, file_size_limit::int as file_size_limit, allowed_mime_types from storage.buckets where id = 'extratos'",
    );
    expect(bucket.public).toBe(false);
    expect(bucket.file_size_limit).toBe(5_242_880);
    expect(bucket.allowed_mime_types).toEqual(expect.arrayContaining(['text/csv', 'application/x-ofx', 'text/plain']));
  });

  it('cada pessoa grava só dentro da própria pasta e com extensão permitida', async () => {
    await upload(a.id, `${a.id}/extrato.csv`);
    await upload(a.id, `${a.id}/banco.OFX`);
    for (const name of [
      `${b.id}/extrato.csv`,
      `${a.id}/malware.exe`,
      `${a.id}/sub/extrato.csv`,
      'extrato.csv',
      `${a.id}/`,
    ]) {
      expect((await sqlError(upload(a.id, name))).code, name).toBe(DENIED);
    }
    const anon = asAnon(db, (q) =>
      q.query("insert into storage.objects (bucket_id, name) values ('extratos', 'x/y.csv')"),
    );
    expect((await sqlError(anon)).code).toBe(DENIED);
  });

  it('só lê e apaga os próprios arquivos', async () => {
    await upload(b.id, `${b.id}/dele.csv`);
    const mine = await asUser(db, a.id, (q) =>
      rows<{ name: string }>(q, "select name from storage.objects where bucket_id = 'extratos' order by name"),
    );
    expect(mine.map((r) => r.name)).toEqual([`${a.id}/banco.OFX`, `${a.id}/extrato.csv`]);
    const others = await asUser(db, a.id, (q) =>
      q.query('delete from storage.objects where name = $1', [`${b.id}/dele.csv`]),
    );
    expect(others.affectedRows).toBe(0);
    const own = await asUser(db, a.id, (q) =>
      q.query('delete from storage.objects where name = $1', [`${a.id}/banco.OFX`]),
    );
    expect(own.affectedRows).toBe(1);
  });

  it('não há política de update: reenviar é criar outro arquivo', async () => {
    const renamed = await asUser(db, a.id, (q) =>
      q.query('update storage.objects set name = $2 where name = $1', [`${a.id}/extrato.csv`, `${a.id}/outro.csv`]),
    );
    expect(renamed.affectedRows).toBe(0);
  });
});

describe('funções do N8N: só service_role', () => {
  const calls: [string, string][] = [
    ['n8n_notification_targets', 'select * from public.n8n_notification_targets()'],
    ['n8n_due_digest', "select public.n8n_due_digest(gen_random_uuid(), '2026-12-17', 3)"],
    ['n8n_claim_notification', "select public.n8n_claim_notification(gen_random_uuid(), 'email', 'k', 't', 'b')"],
    ['n8n_release_notification', 'select public.n8n_release_notification(gen_random_uuid())'],
    [
      'n8n_category_totals',
      "select public.n8n_category_totals(gen_random_uuid(), '2026-12-01', '2026-12-31', '2026-W51')",
    ],
    ['n8n_claim_import_jobs', 'select * from public.n8n_claim_import_jobs(1)'],
    ['n8n_save_import_rows', "select public.n8n_save_import_rows(gen_random_uuid(), '[]'::jsonb)"],
    ['n8n_fail_import_job', "select public.n8n_fail_import_job(gen_random_uuid(), 'x')"],
    ['n8n_yield_investments', 'select * from public.n8n_yield_investments()'],
    ['n8n_apply_yields', "select public.n8n_apply_yields('[]'::jsonb)"],
  ];

  it.each(calls)('%s: pessoa logada e visitante recebem "permission denied"', async (_name, sql) => {
    expect((await sqlError(asUser(db, a.id, (q) => q.query(sql)))).code).toBe(DENIED);
    expect((await sqlError(asAnon(db, (q) => q.query(sql)))).code).toBe(DENIED);
  });

  it('service_role consegue chamar', async () => {
    await asService(db, async (q) => {
      await q.query('select * from public.n8n_notification_targets()');
      await q.query('select * from public.n8n_yield_investments()');
    });
  });
});

describe('n8n_notification_targets', () => {
  it('lista quem ligou alguma automação, com e-mail do login e fuso', async () => {
    await db.query("update public.profiles set timezone = 'America/Manaus' where id = $1", [a.id]);
    await db.query(
      'update public.notification_settings set alerts_enabled = false, ai_tips_enabled = false, yield_enabled = false where user_id = $1',
      [b.id],
    );
    const targets = await asService(db, (q) =>
      rows<{
        user_id: string;
        email: string;
        timezone: string;
        alerts_enabled: boolean;
        alert_hour: number;
        lead_days: number;
      }>(q, 'select * from public.n8n_notification_targets()'),
    );
    expect(targets.map((t) => t.user_id)).toEqual([a.id]); // B desligou tudo
    expect(targets[0]).toMatchObject({ timezone: 'America/Manaus', alert_hour: 7, lead_days: 3, alerts_enabled: true });
    expect(targets[0]?.email).toContain('@');
  });
});

describe('n8n_due_digest', () => {
  interface Digest {
    count: number;
    total: number;
    items: { type: string; label: string; due_date: string; amount: number; days_left: number }[];
  }

  it('junta lançamentos pendentes e faturas fechadas não pagas; ignora o resto', async () => {
    const c = await createPerson('Carla Exemplo');
    const tx = (
      q: PGlite,
      v: {
        kind?: string;
        amount: number;
        date: string;
        description: string;
        pm?: string;
        card?: boolean;
        month?: string;
        cat?: string;
      },
    ) =>
      q.query(
        `insert into public.transactions (kind, amount, date, description, category_id, payment_method, card_id, invoice_month)
         values ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          v.kind ?? 'fixed',
          v.amount,
          v.date,
          v.description,
          v.cat ?? c.food,
          v.pm ?? 'pix',
          v.card === true ? c.card : null,
          v.month ?? null,
        ],
      );
    await asUser(db, c.id, async (q) => {
      // Entram (hoje = 2027-01-03, antecedência de 3 dias):
      await tx(q, { amount: 150_000, date: '2027-01-04', description: 'Aluguel' });
      await tx(q, { amount: 8_000, date: '2026-12-30', description: 'Internet' }); // atrasado
      // Fatura de dezembro: fechou em 25/12 e vence em 05/01.
      await tx(q, {
        amount: 30_000,
        date: '2026-12-10',
        description: 'Compra A',
        pm: 'credit',
        card: true,
        month: '2026-12',
      });
      await tx(q, {
        amount: 20_000,
        date: '2026-12-20',
        description: 'Compra B',
        pm: 'credit',
        card: true,
        month: '2026-12',
      });
      // Ficam de fora:
      await tx(q, { kind: 'income', amount: 500_000, date: '2027-01-04', description: 'Salário', cat: c.salary }); // receita
      await tx(q, { amount: 7_000, date: '2027-02-20', description: 'Longe' }); // fora da janela
      await tx(q, { amount: 6_000, date: '2026-11-01', description: 'Muito velho' }); // mais de 30 dias de atraso
      await tx(q, {
        amount: 5_000,
        date: '2027-01-02',
        description: 'Compra C',
        pm: 'credit',
        card: true,
        month: '2027-01',
      }); // fatura de janeiro ainda aberta
      await q.query(
        `insert into public.transactions (kind, amount, date, description, category_id, payment_method, account_id, status)
         values ('fixed', 9000, '2027-01-05', 'Já pago', $1, 'pix', $2, 'paid')`,
        [c.food, c.account],
      );
    });

    const { d } = await asService(db, (q) =>
      one<{ d: Digest }>(q, "select public.n8n_due_digest($1, '2027-01-03', 3) as d", [c.id]),
    );
    expect(d.items.map((i) => [i.type, i.label, i.due_date, i.amount, i.days_left])).toEqual([
      ['transaction', 'Internet', '2026-12-30', 8_000, -4],
      ['transaction', 'Aluguel', '2027-01-04', 150_000, 1],
      ['invoice', 'Fatura Cartão Aurora', '2027-01-05', 50_000, 2],
    ]);
    expect(d.count).toBe(3);
    expect(d.total).toBe(208_000);
  });

  it('fatura paga some do resumo; antecedência 0 só traz o que vence hoje ou já atrasou', async () => {
    const d = await createPerson('Davi Exemplo');
    await asUser(db, d.id, async (q) => {
      await q.query(
        `insert into public.transactions (kind, amount, date, description, category_id, payment_method, card_id, invoice_month)
         values ('variable', 10000, '2026-12-10', 'Compra', $1, 'credit', $2, '2026-12')`,
        [d.food, d.card],
      );
      await q.query(
        `insert into public.transactions (kind, amount, date, description, category_id, payment_method, account_id)
         values ('fixed', 2000, '2027-01-04', 'Amanhã', $1, 'pix', $2)`,
        [d.food, d.account],
      );
    });
    const labels = (days: number) =>
      asService(db, async (q) => {
        const r = await one<{ d: Digest }>(q, "select public.n8n_due_digest($1, '2027-01-03', $2) as d", [d.id, days]);
        return r.d.items.map((i) => i.label);
      });
    expect(await labels(0)).toEqual([]);
    expect(await labels(2)).toEqual(['Amanhã', 'Fatura Cartão Aurora']);

    await asUser(db, d.id, (q) =>
      q.query(
        `insert into public.invoice_payments (card_id, account_id, invoice_month, amount, date)
         values ($1, $2, '2026-12', 10000, '2027-01-02')`,
        [d.card, d.account],
      ),
    );
    expect(await labels(2)).toEqual(['Amanhã']);
  });
});

describe('n8n_claim_notification', () => {
  it('só quem insere primeiro leva `claimed`; liberar permite tentar de novo', async () => {
    const claim = () =>
      asService(db, async (q) => {
        const r = await one<{ r: { claimed: boolean; id: string | null } }>(
          q,
          `select public.n8n_claim_notification($1, 'telegram', 'due-digest:2027-01-03', 'Título', 'Corpo', '{"count":1}'::jsonb) as r`,
          [a.id],
        );
        return r.r;
      });
    const first = await claim();
    expect(first.claimed).toBe(true);
    expect((await claim()).claimed).toBe(false);
    await asService(db, (q) => q.query('select public.n8n_release_notification($1)', [first.id]));
    expect((await claim()).claimed).toBe(true);
  });
});

describe('n8n_category_totals', () => {
  it('devolve só totais por categoria (sem descrições) e avisa se a semana já tem dicas', async () => {
    const e = await createPerson('Eva Exemplo');
    await asUser(db, e.id, (q) =>
      q.query(
        `insert into public.transactions (kind, amount, date, description, category_id, payment_method, account_id, status) values
         ('variable', 10000, '2026-12-05', 'Segredo do mercado', $1, 'pix', $2, 'paid'),
         ('variable', 2500, '2026-12-06', 'Outra coisa secreta', $1, 'pix', $2, 'paid'),
         ('income', 300000, '2026-12-07', 'Pagamento sigiloso', $3, 'pix', $2, 'paid'),
         ('variable', 9999, '2026-10-01', 'Fora do período', $1, 'pix', $2, 'paid')`,
        [e.food, e.account, e.salary],
      ),
    );
    const totals = () =>
      asService(db, async (q) => {
        const r = await one<{ t: Record<string, unknown> }>(
          q,
          "select public.n8n_category_totals($1, '2026-11-18', '2026-12-17', '2026-W51') as t",
          [e.id],
        );
        return r.t;
      });
    const t = await totals();
    expect(t).toMatchObject({
      has_tips_for_week: false,
      income_total: 300_000,
      expense_total: 12_500,
      categories: [
        { name: 'Salário', kind: 'income', total: 300_000 },
        { name: 'Alimentação', kind: 'expense', total: 12_500 },
      ],
    });
    expect(JSON.stringify(t)).not.toMatch(/sigilo|secret|Segredo|Fora/);

    await asService(db, (q) =>
      q.query(
        "insert into public.fox_messages (user_id, week, position, title, body) values ($1, '2026-W51', 1, 'x', 'y')",
        [e.id],
      ),
    );
    expect((await totals()).has_tips_for_week).toBe(true);
  });
});

describe('rentabilidade', () => {
  const insertInvestment = (cols: string, vals: string) =>
    asUser(db, a.id, (q) =>
      q.query(
        `insert into public.investments (name, type, institution, invested_amount, current_amount, date, liquidity${cols})
         values ('CDB Exemplo', 'cdb', 'Banco Exemplo', 100000, 100000, '2026-01-01', 'daily'${vals})`,
      ),
    );

  it('indexador e % andam juntos e respeitam os limites', async () => {
    expect((await sqlError(insertInvestment(', yield_index', ", 'cdi'"))).code).toBe('23514'); // índice sem %
    expect((await sqlError(insertInvestment(', yield_rate', ', 100'))).code).toBe('23514'); // % sem índice
    expect((await sqlError(insertInvestment(', yield_index, yield_rate', ", 'ipca', 100"))).code).toBe('23514');
    expect((await sqlError(insertInvestment(', yield_index, yield_rate', ", 'cdi', 0"))).code).toBe('23514');
    await insertInvestment(', yield_index, yield_rate', ", 'cdi', 110.5");
  });

  it('n8n_yield_investments só traz quem ligou a automação; n8n_apply_yields é idempotente por data', async () => {
    // B tem um investimento com indexador, mas não ligou a automação.
    await asUser(db, b.id, (q) =>
      q.query(
        `insert into public.investments (name, type, institution, invested_amount, current_amount, date, liquidity, yield_index, yield_rate)
         values ('Tesouro B', 'treasury', 'Banco Exemplo', 50000, 50000, '2026-01-01', 'd1', 'selic', 100)`,
      ),
    );
    await db.query('update public.notification_settings set yield_enabled = true where user_id = $1', [a.id]);
    const list = await asService(db, (q) =>
      rows<{ id: string; user_id: string }>(q, 'select * from public.n8n_yield_investments()'),
    );
    expect(list.map((r) => r.user_id)).toEqual([a.id]);
    const id = list[0]?.id;

    const apply = (amount: number, date: string) =>
      asService(db, async (q) => {
        const r = await one<{ n: number }>(q, 'select public.n8n_apply_yields($1::jsonb) as n', [
          JSON.stringify([{ id, current_amount: amount, date }]),
        ]);
        return r.n;
      });
    expect(await apply(100_061, '2026-12-15')).toBe(1);
    expect(await apply(100_122, '2026-12-15')).toBe(0); // mesma data: não rende de novo
    expect(await apply(100_000, '2026-12-14')).toBe(0); // data mais antiga: ignora
    expect(await apply(100_122, '2026-12-16')).toBe(1);
    expect(
      await one(
        db,
        'select current_amount::int as current_amount, yield_updated_at::text as yield_updated_at from public.investments where id = $1',
        [id],
      ),
    ).toEqual({ current_amount: 100_122, yield_updated_at: '2026-12-16' });
  });

  it('não rende para quem desligou a automação', async () => {
    const [bInvestment] = await rows<{ id: string }>(db, 'select id from public.investments where user_id = $1', [
      b.id,
    ]);
    const n = await asService(db, async (q) => {
      const r = await one<{ n: number }>(q, 'select public.n8n_apply_yields($1::jsonb) as n', [
        JSON.stringify([{ id: bInvestment?.id, current_amount: 1, date: '2026-12-16' }]),
      ]);
      return r.n;
    });
    expect(n).toBe(0);
  });
});

describe('excluir conta', () => {
  it('leva junto as tabelas das automações', async () => {
    const z = await createPerson('Zeca Exemplo');
    await asUser(db, z.id, async (q) => {
      await q.query('insert into public.notification_settings default values');
      await q.query("insert into public.import_jobs (kind, storage_path) values ('csv', $1)", [`${z.id}/x.csv`]);
    });
    await asService(db, (q) =>
      q.query(
        "insert into public.notifications (user_id, kind, channel, dedupe_key, title, body) values ($1, 'due_alert', 'email', 'k', 't', 'b')",
        [z.id],
      ),
    );
    await db.query('delete from auth.users where id = $1', [z.id]);
    for (const table of ['notification_settings', 'notifications', 'import_jobs', 'fox_messages', 'import_rows']) {
      expect(await rows(db, `select 1 from public.${table} where user_id = $1`, [z.id]), table).toEqual([]);
    }
  });
});
