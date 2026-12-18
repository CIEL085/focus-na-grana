/**
 * Gera os workflows do N8N em `n8n/*.json` a partir deste arquivo + `n8n/lib/*.mjs`.
 *
 * Por que gerar: os nós Code do N8N são JavaScript solto dentro do JSON. Para a lógica ter teste (vitest) e uma
 * única fonte, ela mora em `n8n/lib/*.mjs`; este script cola uma CÓPIA (sem os `export`) em cada nó Code.
 *
 * Uso:
 *   node scripts/n8n-gerar.mjs           escreve os JSON
 *   node scripts/n8n-gerar.mjs --check   falha se algum JSON estiver diferente do que seria gerado
 *
 * Os JSON NÃO têm credenciais, URL real, e-mail ou token: só nomes de credenciais como marcador e a URL do
 * Supabase como `SUPABASE_URL_AQUI` (o `n8n-publicar.mjs` troca pelo valor do `.env.local` ao publicar).
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import * as prettier from 'prettier';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

export const SUPABASE_URL_PLACEHOLDER = 'SUPABASE_URL_AQUI';
export const CREDENTIALS = {
  supabase: 'Supabase service_role (Focus na Grana)',
  anthropic: 'Anthropic (Focus na Grana)',
  smtp: 'SMTP (Focus na Grana)',
  telegram: 'Telegram (Focus na Grana)',
};

/** Código de `n8n/lib/<arquivo>` como vai dentro do nó Code: o mesmo texto, sem `export`. */
export function libSource(file) {
  return readFileSync(join(root, 'n8n', 'lib', file), 'utf8')
    .replace(/^export /gm, '')
    .trimEnd();
}

/** Nó Code = cópia das libs + lógica do nó. */
function codeFor(libs, logic) {
  const copies = libs.map(
    (f) =>
      `// ===== cópia de n8n/lib/${f} (não edite aqui: edite o arquivo e rode scripts/n8n-gerar.mjs) =====\n${libSource(f)}`,
  );
  return `${copies.join('\n\n')}\n\n// ===== lógica deste nó =====\n${logic.trim()}\n`;
}

const uuid = (seed) => {
  const h = createHash('sha1').update(seed).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
};

// ---------------------------------------------------------------------------------------------- blocos

const CONFIG = 'Configuração';
const supabaseUrl = `$('${CONFIG}').first().json.supabaseUrl`;

function node(workflow, name, type, typeVersion, parameters, extra = {}) {
  const [x, y] = extra.position ?? [0, 0];
  const { position: _position, ...rest } = extra;
  return { id: uuid(`${workflow}/${name}`), name, type, typeVersion, position: [x, y], parameters, ...rest };
}

const cron = (wf, expression, position) =>
  node(
    wf,
    'Agendamento',
    'n8n-nodes-base.scheduleTrigger',
    1.2,
    { rule: { interval: [{ field: 'cronExpression', expression }] } },
    { position },
  );

function config(wf, position, extra = []) {
  const fields = [{ name: 'supabaseUrl', value: SUPABASE_URL_PLACEHOLDER }, ...extra];
  return node(
    wf,
    CONFIG,
    'n8n-nodes-base.set',
    3.4,
    {
      assignments: {
        assignments: fields.map((f) => ({
          id: uuid(`${wf}/cfg/${f.name}`),
          name: f.name,
          value: f.value,
          type: 'string',
        })),
      },
      options: {},
    },
    { position },
  );
}

/** Chamada de função do Postgres (RPC do PostgREST) com a credencial service_role. */
const rpc = (wf, name, fn, body, position, extra = {}) =>
  node(
    wf,
    name,
    'n8n-nodes-base.httpRequest',
    4.2,
    {
      method: 'POST',
      url: `={{ ${supabaseUrl} }}/rest/v1/rpc/${fn}`,
      authentication: 'predefinedCredentialType',
      nodeCredentialType: 'supabaseApi',
      sendBody: true,
      specifyBody: 'json',
      jsonBody: body,
      options: {},
    },
    { position, credentials: { supabaseApi: { id: null, name: CREDENTIALS.supabase } }, ...extra },
  );

const code = (wf, name, libs, logic, position, mode = 'runOnceForAllItems') =>
  node(wf, name, 'n8n-nodes-base.code', 2, { mode, jsCode: codeFor(libs, logic) }, { position });

const ifNode = (wf, name, left, operator, right, position) =>
  node(
    wf,
    name,
    'n8n-nodes-base.if',
    2.2,
    {
      conditions: {
        options: { caseSensitive: true, leftValue: '', typeValidation: 'strict', version: 2 },
        conditions: [
          {
            id: uuid(`${wf}/${name}/cond`),
            leftValue: left,
            ...(right === undefined ? {} : { rightValue: right }),
            operator,
          },
        ],
        combinator: 'and',
      },
      options: {},
    },
    { position },
  );

const isTrue = { type: 'boolean', operation: 'true', singleValue: true };
const equalsText = { type: 'string', operation: 'equals' };

const sticky = (wf, content, position, width = 460, height = 220) =>
  node(wf, 'Como funciona', 'n8n-nodes-base.stickyNote', 1, { content, width, height }, { position });

/** Liga os nós em fila (saída 0 -> entrada). */
function chain(connections, ...names) {
  for (let i = 0; i < names.length - 1; i += 1) link(connections, names[i], names[i + 1], 0);
}
function link(connections, from, to, output = 0) {
  const outputs = (connections[from] ??= { main: [] }).main;
  while (outputs.length <= output) outputs.push([]);
  outputs[output].push({ node: to, type: 'main', index: 0 });
}

const settings = { executionOrder: 'v1', timezone: 'America/Sao_Paulo' };
const workflow = (name, nodes, connections, extraSettings = {}) => ({
  name,
  nodes,
  connections,
  settings: { ...settings, ...extraSettings },
  active: false,
});

// ----------------------------------------------------------------------------------------- a. Alertas

function alertas() {
  const name = 'Focus na Grana — Alertas de vencimento';
  const wf = 'alertas';
  const prev = "$('Montar mensagens').item.json";
  const nodes = [
    sticky(
      wf,
      [
        '## Alertas de vencimento',
        'A cada hora, vê quem está na janela do horário local do alerta, busca contas e faturas que vencem nos próximos dias (ou atrasaram) e manda um resumo por e-mail e/ou Telegram.',
        'Um resumo por pessoa, dia e canal (o banco impede repetir). Se o envio falhar, a reserva é liberada e a rodada seguinte tenta de novo.',
        '**Antes de ativar:** edite o nó "Configuração" (remetente), crie as credenciais Supabase, SMTP e Telegram e escolha-as nos nós marcados.',
      ].join('\n\n'),
      [0, 0],
      560,
      260,
    ),
    cron(wf, '5 * * * *', [0, 340]),
    config(wf, [250, 340], [{ name: 'remetente', value: 'remetente@exemplo.com' }]),
    rpc(wf, 'Quem recebe automações', 'n8n_notification_targets', '{}', [500, 340]),
    code(
      wf,
      'Quem está na hora',
      ['schedule.mjs'],
      `
const now = new Date();
const out = [];
for (const item of $input.all()) {
  const t = item.json;
  const hasChannel = t.email_enabled || (t.telegram_enabled && t.telegram_chat_id);
  if (!t.alerts_enabled || !hasChannel) continue;
  if (!isAlertWindow(now, t.timezone, t.alert_hour)) continue;
  out.push({ json: { ...t, today: localParts(now, t.timezone).date } });
}
return out;`,
      [750, 340],
    ),
    rpc(
      wf,
      'Itens a vencer',
      'n8n_due_digest',
      '={{ JSON.stringify({ p_user_id: $json.user_id, p_today: $json.today, p_days: $json.lead_days }) }}',
      [1000, 340],
    ),
    code(
      wf,
      'Montar mensagens',
      ['messages.mjs'],
      `
const people = new Map($('Quem está na hora').all().map((i) => [i.json.user_id, i.json]));
const out = [];
for (const item of $input.all()) {
  const digest = item.json;
  const person = people.get(digest.user_id);
  if (!person || !digest.count) continue;
  const { title, body } = buildDueMessage(digest);
  const base = {
    user_id: person.user_id,
    title,
    body,
    dedupe_key: 'due-digest:' + digest.today,
    payload: { count: digest.count, total: digest.total },
  };
  if (person.email_enabled && person.email) out.push({ json: { ...base, channel: 'email', to: person.email } });
  if (person.telegram_enabled && person.telegram_chat_id) {
    out.push({ json: { ...base, channel: 'telegram', to: person.telegram_chat_id } });
  }
}
return out;`,
      [1250, 340],
    ),
    rpc(
      wf,
      'Reservar envio',
      'n8n_claim_notification',
      '={{ JSON.stringify({ p_user_id: $json.user_id, p_channel: $json.channel, p_dedupe_key: $json.dedupe_key, p_title: $json.title, p_body: $json.body, p_payload: $json.payload }) }}',
      [1500, 340],
    ),
    ifNode(wf, 'Reservou?', '={{ $json.claimed }}', isTrue, undefined, [1750, 340]),
    ifNode(wf, 'É e-mail?', `={{ ${prev}.channel }}`, equalsText, 'email', [2000, 280]),
    node(
      wf,
      'Enviar e-mail',
      'n8n-nodes-base.emailSend',
      2.1,
      {
        fromEmail: `={{ ${supabaseUrl.replace('supabaseUrl', 'remetente')} }}`,
        toEmail: `={{ ${prev}.to }}`,
        subject: `={{ ${prev}.title }}`,
        emailFormat: 'text',
        text: `={{ ${prev}.body }}`,
        options: { appendAttribution: false },
      },
      {
        position: [2250, 200],
        onError: 'continueErrorOutput',
        credentials: { smtp: { id: null, name: CREDENTIALS.smtp } },
      },
    ),
    node(
      wf,
      'Enviar Telegram',
      'n8n-nodes-base.telegram',
      1.2,
      {
        chatId: `={{ ${prev}.to }}`,
        text: `={{ ${prev}.title + '\\n\\n' + ${prev}.body }}`,
        additionalFields: { appendAttribution: false },
      },
      {
        position: [2250, 400],
        onError: 'continueErrorOutput',
        credentials: { telegramApi: { id: null, name: CREDENTIALS.telegram } },
      },
    ),
    rpc(
      wf,
      'Liberar reserva',
      'n8n_release_notification',
      "={{ JSON.stringify({ p_id: $('Reservar envio').item.json.id }) }}",
      [2500, 560],
    ),
  ];
  const c = {};
  chain(
    c,
    'Agendamento',
    CONFIG,
    'Quem recebe automações',
    'Quem está na hora',
    'Itens a vencer',
    'Montar mensagens',
    'Reservar envio',
    'Reservou?',
  );
  link(c, 'Reservou?', 'É e-mail?', 0);
  link(c, 'É e-mail?', 'Enviar e-mail', 0);
  link(c, 'É e-mail?', 'Enviar Telegram', 1);
  link(c, 'Enviar e-mail', 'Liberar reserva', 1);
  link(c, 'Enviar Telegram', 'Liberar reserva', 1);
  return workflow(name, nodes, c);
}

// ------------------------------------------------------------------------------------------- b. Dicas

function dicas() {
  const name = 'Focus na Grana — Dicas do Fox por IA';
  const wf = 'dicas';
  const nodes = [
    sticky(
      wf,
      [
        '## Dicas do Fox por IA',
        'Toda segunda-feira, para quem ligou a automação, manda **só totais por categoria** dos últimos 30 dias (nunca descrição de lançamento) ao modelo `claude-haiku-5-5` e grava de 3 a 5 dicas em `fox_messages`.',
        'A resposta é validada (JSON, tamanho, sem link e sem conselho de investimento). Uma leva por semana por pessoa: rodar de novo não duplica nem gasta a IA à toa.',
        '**Antes de ativar:** crie as credenciais Supabase e Anthropic e escolha-as nos nós marcados; edite a URL em "Configuração".',
      ].join('\n\n'),
      [0, 0],
      560,
      260,
    ),
    cron(wf, '0 9 * * 1', [0, 340]),
    config(wf, [250, 340]),
    rpc(wf, 'Quem recebe automações', 'n8n_notification_targets', '{}', [500, 340]),
    code(
      wf,
      'Quem ligou as dicas',
      ['schedule.mjs'],
      `
const now = new Date();
const out = [];
for (const item of $input.all()) {
  const t = item.json;
  if (!t.ai_tips_enabled) continue;
  const today = localParts(now, t.timezone).date;
  out.push({ json: { user_id: t.user_id, from: addDays(today, -29), to: today, week: isoWeekKey(today) } });
}
return out;`,
      [750, 340],
    ),
    rpc(
      wf,
      'Totais por categoria',
      'n8n_category_totals',
      '={{ JSON.stringify({ p_user_id: $json.user_id, p_from: $json.from, p_to: $json.to, p_week: $json.week }) }}',
      [1000, 340],
    ),
    code(
      wf,
      'Montar pedido',
      ['messages.mjs'],
      `
const weeks = new Map($('Quem ligou as dicas').all().map((i) => [i.json.user_id, i.json.week]));
const out = [];
for (const item of $input.all()) {
  const totals = item.json;
  if (totals.has_tips_for_week || !totals.expense_total || totals.categories.length === 0) continue;
  out.push({ json: { user_id: totals.user_id, week: weeks.get(totals.user_id), request: buildTipsRequest(totals) } });
}
return out;`,
      [1250, 340],
    ),
    node(
      wf,
      'Pedir dicas à IA',
      'n8n-nodes-base.httpRequest',
      4.2,
      {
        method: 'POST',
        url: 'https://api.anthropic.com/v1/messages',
        authentication: 'predefinedCredentialType',
        nodeCredentialType: 'anthropicApi',
        sendHeaders: true,
        headerParameters: { parameters: [{ name: 'anthropic-version', value: '2023-06-01' }] },
        sendBody: true,
        specifyBody: 'json',
        jsonBody: '={{ JSON.stringify($json.request) }}',
        options: { timeout: 60000 },
      },
      {
        position: [1500, 340],
        onError: 'continueRegularOutput',
        retryOnFail: true,
        maxTries: 2,
        waitBetweenTries: 5000,
        credentials: { anthropicApi: { id: null, name: CREDENTIALS.anthropic } },
      },
    ),
    code(
      wf,
      'Validar dicas',
      ['messages.mjs'],
      `
const requests = $('Montar pedido').all();
const out = [];
$input.all().forEach((item, index) => {
  const request = requests[item.pairedItem?.item ?? index]?.json;
  if (!request) return;
  const result = validateTips(item.json.content?.[0]?.text);
  if (!result.ok) return;
  const rows = result.tips.map((tip, i) => ({
    user_id: request.user_id,
    week: request.week,
    position: i + 1,
    title: tip.title,
    body: tip.body,
    mascot_state: tip.mood,
    model: TIPS_MODEL,
  }));
  out.push({ json: { rows } });
});
return out;`,
      [1750, 340],
    ),
    node(
      wf,
      'Gravar dicas',
      'n8n-nodes-base.httpRequest',
      4.2,
      {
        method: 'POST',
        url: `={{ ${supabaseUrl} }}/rest/v1/fox_messages?on_conflict=user_id,week,position`,
        authentication: 'predefinedCredentialType',
        nodeCredentialType: 'supabaseApi',
        sendHeaders: true,
        headerParameters: { parameters: [{ name: 'Prefer', value: 'resolution=ignore-duplicates,return=minimal' }] },
        sendBody: true,
        specifyBody: 'json',
        jsonBody: '={{ JSON.stringify($json.rows) }}',
        options: {},
      },
      { position: [2000, 340], credentials: { supabaseApi: { id: null, name: CREDENTIALS.supabase } } },
    ),
  ];
  const c = {};
  chain(
    c,
    'Agendamento',
    CONFIG,
    'Quem recebe automações',
    'Quem ligou as dicas',
    'Totais por categoria',
    'Montar pedido',
    'Pedir dicas à IA',
    'Validar dicas',
    'Gravar dicas',
  );
  return workflow(name, nodes, c);
}

// ------------------------------------------------------------------------------------- c. Importação

function importacao() {
  const name = 'Focus na Grana — Importação de extrato';
  const wf = 'importacao';
  const nodes = [
    sticky(
      wf,
      [
        '## Importação de extrato (CSV/OFX)',
        'A cada minuto, reserva os envios com status `pending` (atômico: duas execuções nunca pegam o mesmo), baixa o arquivo do Storage, normaliza e grava em `import_rows` (status `ready`) ou marca `error` com uma mensagem em português.',
        'O N8N **nunca grava em `transactions`**: a pessoa revisa no app e só então o app cria os lançamentos.',
        '**Antes de ativar:** crie a credencial Supabase e escolha-a nos nós marcados; edite a URL em "Configuração".',
      ].join('\n\n'),
      [0, 0],
      560,
      240,
    ),
    cron(wf, '* * * * *', [0, 340]),
    config(wf, [250, 340]),
    rpc(wf, 'Reservar importações', 'n8n_claim_import_jobs', '={{ JSON.stringify({ p_limit: 5 }) }}', [500, 340]),
    // Segunda barreira (o banco já exige o formato): só segue com caminho `<uuid>/<nome>.(csv|ofx|txt)`, sem `..`
    // nem `?`, para a URL com a service_role nunca sair do bucket `extratos`.
    ifNode(
      wf,
      'Tem envio?',
      "={{ /^[0-9a-f-]{36}\\/[0-9a-z_-]{1,100}\\.(csv|ofx|txt)$/i.test($json.storage_path ?? '') }}",
      isTrue,
      undefined,
      [750, 340],
    ),
    node(
      wf,
      'Baixar arquivo',
      'n8n-nodes-base.httpRequest',
      4.2,
      {
        method: 'GET',
        url: `={{ ${supabaseUrl} }}/storage/v1/object/extratos/{{ $json.storage_path.split('/').map(encodeURIComponent).join('/') }}`,
        authentication: 'predefinedCredentialType',
        nodeCredentialType: 'supabaseApi',
        options: { timeout: 60000, response: { response: { responseFormat: 'file', outputPropertyName: 'data' } } },
      },
      {
        position: [1000, 340],
        onError: 'continueRegularOutput',
        credentials: { supabaseApi: { id: null, name: CREDENTIALS.supabase } },
      },
    ),
    code(
      wf,
      'Ler extrato',
      ['statement.mjs'],
      `
const job = $('Reservar importações').item.json;
try {
  const buffer = await this.helpers.getBinaryDataBuffer($itemIndex, 'data');
  const { rows } = parseStatement(job.kind, decodeText(buffer));
  return {
    json: {
      job_id: job.id,
      ok: true,
      rows: rows.map((r) => ({ date: r.date, description: r.description, amount: r.amount, external_id: r.externalId ?? null })),
    },
  };
} catch (error) {
  const message =
    error instanceof StatementError
      ? error.message
      : 'Não consegui ler este arquivo. Confira se é um extrato em CSV ou OFX do banco.';
  return { json: { job_id: job.id, ok: false, message } };
}`,
      [1250, 340],
      'runOnceForEachItem',
    ),
    ifNode(wf, 'Leu o extrato?', '={{ $json.ok }}', isTrue, undefined, [1500, 340]),
    rpc(
      wf,
      'Gravar linhas',
      'n8n_save_import_rows',
      '={{ JSON.stringify({ p_job_id: $json.job_id, p_rows: $json.rows }) }}',
      [1750, 280],
      { onError: 'continueErrorOutput' },
    ),
    rpc(
      wf,
      'Marcar erro de leitura',
      'n8n_fail_import_job',
      '={{ JSON.stringify({ p_job_id: $json.job_id, p_message: $json.message }) }}',
      [1750, 480],
    ),
    rpc(
      wf,
      'Marcar erro ao gravar',
      'n8n_fail_import_job',
      "={{ JSON.stringify({ p_job_id: $('Ler extrato').item.json.job_id, p_message: 'Não consegui salvar as linhas do extrato. Tente enviar o arquivo de novo.' }) }}",
      [2000, 360],
    ),
  ];
  const c = {};
  chain(
    c,
    'Agendamento',
    CONFIG,
    'Reservar importações',
    'Tem envio?',
    'Baixar arquivo',
    'Ler extrato',
    'Leu o extrato?',
  );
  link(c, 'Leu o extrato?', 'Gravar linhas', 0);
  link(c, 'Leu o extrato?', 'Marcar erro de leitura', 1);
  link(c, 'Gravar linhas', 'Marcar erro ao gravar', 1);
  // Roda a cada minuto: só guarda no histórico do N8N as execuções que deram erro.
  return workflow(name, nodes, c, { saveDataSuccessExecution: 'none' });
}

// ---------------------------------------------------------------------------------- d. Rentabilidade

function rentabilidade() {
  const name = 'Focus na Grana — Rentabilidade';
  const wf = 'rentabilidade';
  const bcb = (serie) => `https://api.bcb.gov.br/dados/serie/bcdata.sgs.${serie}/dados/ultimos/1?formato=json`;
  const taxa = (title, serie, position) =>
    node(
      wf,
      title,
      'n8n-nodes-base.httpRequest',
      4.2,
      { method: 'GET', url: bcb(serie), options: { timeout: 30000 } },
      { position, retryOnFail: true, maxTries: 3, waitBetweenTries: 5000 },
    );
  const nodes = [
    sticky(
      wf,
      [
        '## Rentabilidade',
        'Em dia útil, busca a taxa diária do CDI (série 12) e da Selic (série 11) na API pública do Banco Central e atualiza o valor atual dos investimentos que têm indexador, para quem ligou a automação.',
        'Idempotente: cada investimento só recebe uma taxa por data (`yield_updated_at`). Rodar duas vezes, ou no fim de semana, não rende em dobro.',
        '**Antes de ativar:** crie a credencial Supabase e escolha-a nos nós marcados; edite a URL em "Configuração".',
      ].join('\n\n'),
      [0, 0],
      560,
      240,
    ),
    cron(wf, '0 10 * * 1-5', [0, 340]),
    config(wf, [250, 340]),
    taxa('Taxa CDI', 12, [500, 340]),
    taxa('Taxa Selic', 11, [750, 340]),
    rpc(wf, 'Investimentos com indexador', 'n8n_yield_investments', '{}', [1000, 340]),
    code(
      wf,
      'Calcular rendimento',
      ['yield.mjs'],
      `
const rates = {
  cdi: parseBcbRate([$('Taxa CDI').first().json]),
  selic: parseBcbRate([$('Taxa Selic').first().json]),
};
const updates = planYieldUpdates($input.all().map((i) => i.json), rates);
if (updates.length === 0) return [];
return [{ json: { updates } }];`,
      [1250, 340],
    ),
    rpc(
      wf,
      'Gravar rendimentos',
      'n8n_apply_yields',
      '={{ JSON.stringify({ p_updates: $json.updates }) }}',
      [1500, 340],
    ),
  ];
  const c = {};
  chain(
    c,
    'Agendamento',
    CONFIG,
    'Taxa CDI',
    'Taxa Selic',
    'Investimentos com indexador',
    'Calcular rendimento',
    'Gravar rendimentos',
  );
  return workflow(name, nodes, c);
}

// -------------------------------------------------------------------------------------------- saída

export const WORKFLOW_FILES = {
  'focus-na-grana-alertas-de-vencimento.json': alertas,
  'focus-na-grana-dicas-do-fox-por-ia.json': dicas,
  'focus-na-grana-importacao-de-extrato.json': importacao,
  'focus-na-grana-rentabilidade.json': rentabilidade,
};

/** { arquivo: texto JSON já formatado como o prettier do projeto deixaria }. */
export async function renderWorkflows() {
  const options = { ...((await prettier.resolveConfig(join(root, 'n8n', 'x.json'))) ?? {}), parser: 'json' };
  const out = {};
  for (const [file, build] of Object.entries(WORKFLOW_FILES)) {
    out[file] = await prettier.format(JSON.stringify(build()), options);
  }
  return out;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const check = process.argv.includes('--check');
  const rendered = await renderWorkflows();
  let stale = 0;
  for (const [file, text] of Object.entries(rendered)) {
    const path = join(root, 'n8n', file);
    if (check) {
      if (!existsSync(path) || readFileSync(path, 'utf8') !== text) {
        console.error(`Desatualizado: n8n/${file} (rode: node scripts/n8n-gerar.mjs)`);
        stale += 1;
      }
    } else {
      writeFileSync(path, text);
      console.log(`n8n/${file}`);
    }
  }
  process.exit(stale > 0 ? 1 : 0);
}
