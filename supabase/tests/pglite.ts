/**
 * Harness dos testes de SQL: um Postgres de verdade (PGlite, em memória, sem Docker) com o mínimo do Supabase
 * por cima e TODAS as migrations de `supabase/migrations/` aplicadas em ordem.
 *
 * API (a mesma para quem escrever novos testes):
 *
 * - `createTestDb(options?)`            cria o banco: shim do Supabase + migrations (+ `seed.sql` se `seed: true`).
 * - `createUser(db, options?)`          insere em `auth.users` (como o GoTrue faz) e devolve o id. O trigger do
 *                                       cadastro cria o perfil e as categorias/tags padrão.
 * - `asUser(db, userId, fn)`            roda `fn` como a pessoa `userId`: papel `authenticated` + JWT com `sub`.
 *                                       A RLS vale. NÃO aninhe chamadas (é uma sessão só).
 * - `asAnon(db, fn)`                    roda `fn` como visitante sem login (papel `anon`).
 * - `asService(db, fn)`                 roda `fn` como `service_role` (ignora a RLS), como o N8N faz.
 * - `sqlError(promise)`                 espera que a promessa FALHE e devolve `{ code, message, hint, constraint }`
 *                                       (para conferir `P0V01`/`P0C01`/`P0N01`, `23505`, `42501`...).
 * - `one(db, sql, params?)`             primeira linha de uma consulta (ou lança se não vier nenhuma).
 * - `rows(db, sql, params?)`            todas as linhas.
 *
 * O que o shim imita do Supabase: schema `auth` (`users`, `identities`, `uid()`, `role()`, `jwt()`), papéis `anon`,
 * `authenticated` e `service_role`, schema `storage` (`buckets`, `objects`, `foldername()`), schema `extensions` com
 * `pgcrypto`, a publicação `supabase_realtime` e os privilégios padrão do schema `public`.
 *
 * Diferença conhecida: o PGlite roda uma versão mais nova do Postgres que a do Supabase (17); nada do que as
 * migrations usam muda de uma para outra.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

const SUPABASE_DIR = join(import.meta.dirname, '..');

const SHIM = `
create role anon nologin noinherit;
create role authenticated nologin noinherit;
create role service_role nologin noinherit bypassrls;

create schema extensions;
create extension pgcrypto schema extensions;

create schema auth;
create table auth.users (
  instance_id uuid,
  id uuid primary key default gen_random_uuid(),
  aud text,
  role text,
  email text,
  encrypted_password text,
  email_confirmed_at timestamptz,
  raw_app_meta_data jsonb not null default '{}'::jsonb,
  raw_user_meta_data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  confirmation_token text,
  email_change text,
  email_change_token_new text,
  recovery_token text
);
create table auth.identities (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  provider_id text not null,
  identity_data jsonb not null default '{}'::jsonb,
  provider text not null,
  last_sign_in_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create function auth.jwt() returns jsonb language sql stable as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim', true), ''),
    nullif(current_setting('request.jwt.claims', true), '')
  )::jsonb
$$;
create function auth.uid() returns uuid language sql stable as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim.sub', true), ''),
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')
  )::uuid
$$;
create function auth.role() returns text language sql stable as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim.role', true), ''),
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role')
  )::text
$$;

create schema storage;
create table storage.buckets (
  id text primary key,
  name text not null unique,
  owner uuid,
  public boolean default false,
  file_size_limit bigint,
  allowed_mime_types text[],
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
create table storage.objects (
  id uuid primary key default gen_random_uuid(),
  bucket_id text references storage.buckets (id),
  name text,
  owner uuid,
  metadata jsonb,
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  unique (bucket_id, name)
);
alter table storage.objects enable row level security;
create function storage.foldername(name text) returns text[] language sql immutable as $$
  select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1]
$$;
create function storage.filename(name text) returns text language sql immutable as $$
  select (string_to_array(name, '/'))[array_length(string_to_array(name, '/'), 1)]
$$;

create publication supabase_realtime;

grant usage on schema public, extensions to anon, authenticated, service_role;
grant usage on schema auth, storage to anon, authenticated, service_role;
grant execute on function auth.jwt(), auth.uid(), auth.role() to anon, authenticated, service_role;
grant execute on function storage.foldername(text), storage.filename(text) to anon, authenticated, service_role;
grant all on all tables in schema auth to service_role;
grant select on storage.buckets to anon, authenticated, service_role;
grant select, insert, update, delete on storage.objects to authenticated, service_role;

-- Privilégios padrão do schema public no Supabase: tudo para os papéis da API (a RLS e os grants explícitos
-- das migrations é que restringem).
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
`;

export interface CreateTestDbOptions {
  /** Também roda `supabase/seed.sql` (duas contas fictícias com histórico). Padrão: false. */
  seed?: boolean;
}

/** Banco novo e vazio, com o shim do Supabase e todas as migrations aplicadas em ordem. */
export async function createTestDb(options: CreateTestDbOptions = {}): Promise<PGlite> {
  const db = new PGlite({ extensions: { pgcrypto } });
  await db.waitReady;
  await db.exec(SHIM);
  const dir = join(SUPABASE_DIR, 'migrations');
  for (const file of readdirSync(dir)
    .filter((f) => f.endsWith('.sql'))
    .sort()) {
    try {
      await db.exec(readFileSync(join(dir, file), 'utf8'));
    } catch (error) {
      throw new Error(`Falha na migration ${file}: ${error instanceof Error ? error.message : String(error)}`, {
        cause: error,
      });
    }
  }
  if (options.seed === true) await db.exec(readFileSync(join(SUPABASE_DIR, 'seed.sql'), 'utf8'));
  return db;
}

export interface CreateUserOptions {
  id?: string;
  email?: string;
  /** Nome de exibição (vai em `raw_user_meta_data`, como no cadastro do app). */
  displayName?: string;
}

/** Cria uma pessoa em `auth.users` (o trigger do cadastro cria o perfil e os catálogos padrão). Devolve o id. */
export async function createUser(db: PGlite, options: CreateUserOptions = {}): Promise<string> {
  const id = options.id ?? crypto.randomUUID();
  const email = options.email ?? `${id.slice(0, 8)}@exemplo.test`;
  const meta = options.displayName === undefined ? {} : { display_name: options.displayName };
  await db.query('insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3::jsonb)', [
    id,
    email,
    JSON.stringify(meta),
  ]);
  return id;
}

async function withRole<T>(
  db: PGlite,
  role: string,
  claims: object | null,
  fn: (db: PGlite) => Promise<T>,
): Promise<T> {
  await db.query("select set_config('request.jwt.claims', $1, false)", [claims === null ? '' : JSON.stringify(claims)]);
  await db.exec(`set role ${role}`);
  try {
    return await fn(db);
  } finally {
    await db.exec('reset role');
    await db.exec("select set_config('request.jwt.claims', '', false)");
  }
}

/** Roda `fn` como a pessoa `userId` (papel `authenticated`, JWT com `sub = userId`). A RLS vale. */
export function asUser<T>(db: PGlite, userId: string, fn: (db: PGlite) => Promise<T>): Promise<T> {
  return withRole(db, 'authenticated', { sub: userId, role: 'authenticated' }, fn);
}

/** Roda `fn` como visitante sem login. */
export function asAnon<T>(db: PGlite, fn: (db: PGlite) => Promise<T>): Promise<T> {
  return withRole(db, 'anon', { role: 'anon' }, fn);
}

/** Roda `fn` como `service_role` (ignora a RLS), como o N8N. */
export function asService<T>(db: PGlite, fn: (db: PGlite) => Promise<T>): Promise<T> {
  return withRole(db, 'service_role', { role: 'service_role' }, fn);
}

export async function rows<T = Record<string, unknown>>(db: PGlite, sql: string, params: unknown[] = []): Promise<T[]> {
  return (await db.query<T>(sql, params)).rows;
}

export async function one<T = Record<string, unknown>>(db: PGlite, sql: string, params: unknown[] = []): Promise<T> {
  const [first] = await rows<T>(db, sql, params);
  if (first === undefined) throw new Error(`A consulta não devolveu linhas: ${sql}`);
  return first;
}

export interface SqlErrorInfo {
  code: string;
  message: string;
  hint: string | undefined;
  constraint: string | undefined;
}

/** Espera que a promessa falhe e devolve os dados do erro do Postgres. Se ela der certo, o teste falha. */
export async function sqlError(promise: Promise<unknown>): Promise<SqlErrorInfo> {
  try {
    await promise;
  } catch (error) {
    const e = error as { code?: string; message?: string; hint?: string; constraint?: string };
    return { code: e.code ?? '', message: e.message ?? '', hint: e.hint, constraint: e.constraint };
  }
  throw new Error('Era esperado um erro do banco, mas a operação deu certo.');
}
