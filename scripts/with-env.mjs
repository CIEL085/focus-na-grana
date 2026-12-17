/**
 * Roda um comando com as variáveis do `.env.local` carregadas (sem imprimir nenhum valor).
 * Uso: node scripts/with-env.mjs <comando> [args...]
 * Os argumentos podem citar variáveis como `$SUPABASE_DB_URL`, expandidas aqui (funciona no Windows).
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';

const env = { ...process.env };
for (const file of ['.env', '.env.local']) {
  if (!existsSync(file)) continue;
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    let value = m[2];
    if (/^(['"]).*\1$/.test(value)) value = value.slice(1, -1);
    if (value !== '') env[m[1]] = value;
  }
}

const [cmd, ...rest] = process.argv.slice(2);
if (!cmd) {
  console.error('Uso: node scripts/with-env.mjs <comando> [args...]');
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
