/**
 * Publica os workflows de `n8n/*.json` na instância do N8N pela API pública (Community, self-hosted).
 *
 * Uso:  node scripts/with-env.mjs node scripts/n8n-publicar.mjs [--dry-run] [--ativar]
 *
 * - Lê `N8N_API_URL` e `N8N_API_KEY` do ambiente (o `with-env.mjs` carrega o `.env.local`). Nunca imprime valores.
 * - Garante a tag `focus-na-grana`, cria ou atualiza cada workflow pelo NOME e o deixa desativado.
 * - Liga cada nó à credencial de mesmo nome e tipo que você criou no N8N (ex.: "Supabase service_role (Focus na Grana)").
 * - `--ativar` ativa os workflows cujas credenciais todas existem; os outros ficam desativados, com a lista do que falta.
 * - Troca o marcador `SUPABASE_URL_AQUI` pela URL do Supabase (`SUPABASE_URL` ou `VITE_SUPABASE_URL`), se existir.
 * - `--dry-run` só lê (lista workflows e tags) e diz o que faria. Não escreve nada.
 * - Esta instância não tem pastas/projetos (403/404): não use. A API rejeita campos extras no POST/PUT, então vai só
 *   `name`, `nodes`, `connections` e `settings`; a tag é aplicada pelo endpoint de tags do workflow.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const TAG = 'focus-na-grana';
const PLACEHOLDER = 'SUPABASE_URL_AQUI';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dryRun = process.argv.includes('--dry-run');
const activate = process.argv.includes('--ativar');

const fail = (message) => {
  console.error(message);
  process.exit(1);
};

const rawUrl = (process.env.N8N_API_URL ?? '').trim().replace(/\/+$/, '');
const apiKey = (process.env.N8N_API_KEY ?? '').trim();
if (!rawUrl || !apiKey)
  fail('Defina N8N_API_URL e N8N_API_KEY no .env.local (rode via: node scripts/with-env.mjs ...).');
const base = /\/api\/v1$/.test(rawUrl) ? rawUrl : `${rawUrl}/api/v1`;

async function api(method, path, body) {
  let response;
  try {
    response = await fetch(`${base}${path}`, {
      method,
      headers: {
        'X-N8N-API-KEY': apiKey,
        Accept: 'application/json',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  } catch {
    fail(`Não consegui falar com o N8N (${method} ${path}). Confira N8N_API_URL e a rede.`);
  }
  const text = await response.text();
  let json;
  try {
    json = text ? JSON.parse(text) : undefined;
  } catch {
    json = undefined;
  }
  if (!response.ok) {
    const detail = typeof json?.message === 'string' ? `: ${json.message.slice(0, 200)}` : '';
    fail(`N8N respondeu ${response.status} em ${method} ${path}${detail}`);
  }
  return json;
}

/** Junta as páginas de uma listagem (`{ data, nextCursor }`). */
async function listAll(path) {
  const all = [];
  let cursor;
  do {
    const sep = path.includes('?') ? '&' : '?';
    const page = await api('GET', `${path}${sep}limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`);
    all.push(...(page?.data ?? []));
    cursor = page?.nextCursor ?? undefined;
  } while (cursor);
  return all;
}

const supabaseUrl = (process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL ?? '').trim().replace(/\/+$/, '');

function load(file) {
  const wf = JSON.parse(readFileSync(join(root, 'n8n', file), 'utf8'));
  let text = JSON.stringify({ name: wf.name, nodes: wf.nodes, connections: wf.connections, settings: wf.settings });
  if (supabaseUrl) text = text.replaceAll(PLACEHOLDER, JSON.stringify(supabaseUrl).slice(1, -1));
  return JSON.parse(text);
}

const files = readdirSync(join(root, 'n8n'))
  .filter((f) => f.endsWith('.json') && !f.startsWith('credentials'))
  .sort();
if (files.length === 0) fail('Nenhum workflow em n8n/*.json.');
if (!supabaseUrl)
  console.warn(`Aviso: SUPABASE_URL/VITE_SUPABASE_URL não definida; o nó "Configuração" fica com ${PLACEHOLDER}.`);

const credentials = await listAll('/credentials');

/** Troca a referência por nome (o JSON do repo não tem ids) pela credencial da instância. Devolve o que faltou. */
function bindCredentials(wf) {
  const missing = new Set();
  for (const node of wf.nodes) {
    for (const [type, ref] of Object.entries(node.credentials ?? {})) {
      const found = credentials.find((c) => c.type === type && c.name === ref.name);
      if (found) node.credentials[type] = { id: found.id, name: found.name };
      else missing.add(`${ref.name} [${type}]`);
    }
  }
  return [...missing];
}

const existing = await listAll('/workflows');
const tags = await listAll('/tags');
let tag = tags.find((t) => t.name === TAG);
console.log(
  dryRun
    ? '[dry-run] só leitura, nada será escrito.'
    : `Publicando${activate ? ' e ativando o que estiver completo' : ' (desativados)'}.`,
);
console.log(`Workflows na instância: ${existing.length}. Tag "${TAG}": ${tag ? 'existe' : 'não existe'}.`);

if (!tag) {
  if (dryRun) console.log(`[dry-run] criaria a tag "${TAG}".`);
  else tag = await api('POST', '/tags', { name: TAG });
}

for (const file of files) {
  const wf = load(file);
  const missing = bindCredentials(wf);
  const current = existing.find((w) => w.name === wf.name);
  if (missing.length) console.log(`  "${wf.name}": falta credencial ${missing.join(', ')}.`);
  if (dryRun) {
    console.log(
      current
        ? `[dry-run] atualizaria "${wf.name}" (id ${current.id}${current.active ? ', ATIVO: seria desativado' : ''}).`
        : `[dry-run] criaria "${wf.name}".`,
    );
    continue;
  }
  if (current?.active) await api('POST', `/workflows/${current.id}/deactivate`);
  const saved = current ? await api('PUT', `/workflows/${current.id}`, wf) : await api('POST', '/workflows', wf);
  const id = saved?.id ?? current?.id;
  const keep = (current?.tags ?? saved?.tags ?? []).filter((t) => t.id !== tag.id).map((t) => ({ id: t.id }));
  await api('PUT', `/workflows/${id}/tags`, [...keep, { id: tag.id }]);
  const on = activate && missing.length === 0;
  if (on) await api('POST', `/workflows/${id}/activate`);
  console.log(`${current ? 'Atualizado' : 'Criado'}: "${wf.name}" (id ${id}), ${on ? 'ATIVO' : 'desativado'}.`);
}
