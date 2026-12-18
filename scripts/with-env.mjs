/**
 * Roda um comando com as variáveis do `.env.local` carregadas (sem imprimir nenhum valor).
 * Uso: node scripts/with-env.mjs [--local] <comando> [args...]
 * `--local` carrega por cima o `.env.supabase-local` (Supabase local no Docker do WSL, gerado por `supabase status`).
 * Os argumentos podem citar variáveis como `$SUPABASE_DB_URL`, expandidas aqui (funciona no Windows).
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';

const argv = process.argv.slice(2);
const local = argv[0] === '--local';
if (local) argv.shift();

const env = { ...process.env };
for (const file of ['.env', '.env.local', ...(local ? ['.env.supabase-local'] : [])]) {
  if (!existsSync(file)) continue;
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    let value = m[2];
    if (/^(['"]).*\1$/.test(value)) value = value.slice(1, -1);
    if (value !== '') env[m[1]] = value;
  }
}

const [cmd, ...rest] = argv;
if (!cmd) {
  console.error('Uso: node scripts/with-env.mjs [--local] <comando> [args...]');
  process.exit(1);
}
const args = rest.map((a) =>
  a.replace(/\$([A-Z_][A-Z0-9_]*)/g, (_, name) => {
    if (!env[name]) {
      console.error(`Variável ${name} não definida no .env.local.`);
      process.exit(1);
    }
    return env[name];
  }),
);
const result = spawnSync(cmd, args, { stdio: 'inherit', env, shell: process.platform === 'win32' });
process.exit(result.status ?? 1);
