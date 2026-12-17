/**
 * Automações no Supabase (Etapa 7, lado do app): configurações dos alertas, dicas do Fox por IA e importação de
 * extrato. O N8N faz o trabalho no servidor; aqui só lemos e gravamos as linhas que ele usa (RLS vale).
 * Contrato do banco: docs/fase-2/agentes/automacoes.md.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { z } from 'zod';

import {
  parseMascotState,
  type ConfirmImportInput,
  type FoxMessage,
  type ImportJob,
  type ImportKind,
  type ImportResult,
  type ImportRow,
  type ImportStatus,
  type NotificationSettings,
} from '@/types/automations';
import { confirmImportInputSchema, importRowPatchSchema } from '@/types/automations';

import {
  assertStatementFile,
  defaultNotificationSettings,
  isFoxMessageActive,
  mergeNotificationSettings,
} from '../automations-shared';
import { ConflictError, NotFoundError, ValidationError } from '../errors';
import type { AutomationsService } from '../types';
import { getSupabase } from './client';
import { toServiceError } from './errors';

const BUCKET = 'extratos';
/** O PostgREST devolve no máximo 1000 linhas por pedido; o extrato pode ter até 5000. */
const PAGE = 1000;

interface SettingsRow {
  email_enabled: boolean;
  telegram_enabled: boolean;
  telegram_chat_id: string | null;
  alerts_enabled: boolean;
  lead_days: number;
  alert_hour: number;
  ai_tips_enabled: boolean;
  yield_enabled: boolean;
}

interface FoxRow {
  id: string;
  week: string;
  position: number;
  title: string;
  body: string;
  mascot_state: string | null;
  read_at: string | null;
  expires_at: string;
  created_at: string;
}

interface JobRow {
  id: string;
  kind: ImportKind;
  storage_path: string;
  original_name: string | null;
  account_id: string | null;
  status: ImportStatus;
  error_message: string | null;
  rows_count: number;
  created_at: string;
  updated_at: string;
}

interface RowRow {
  id: string;
  job_id: string;
  position: number;
  date: string;
  description: string;
  amount: number;
  category_id: string | null;
  selected: boolean;
}

export function settingsFromRow(row: SettingsRow): NotificationSettings {
  return {
    emailEnabled: row.email_enabled,
    telegramEnabled: row.telegram_enabled,
    ...(row.telegram_chat_id === null ? {} : { telegramChatId: row.telegram_chat_id }),
    alertsEnabled: row.alerts_enabled,
    leadDays: row.lead_days,
    alertHour: row.alert_hour,
    aiTipsEnabled: row.ai_tips_enabled,
    yieldEnabled: row.yield_enabled,
  };
}

export function foxMessageFromRow(row: FoxRow): FoxMessage {
  const mascotState = parseMascotState(row.mascot_state);
  return {
    id: row.id,
    week: row.week,
    position: row.position,
    title: row.title,
    body: row.body,
    ...(mascotState === undefined ? {} : { mascotState }),
    ...(row.read_at === null ? {} : { readAt: row.read_at }),
    expiresAt: row.expires_at,
    createdAt: row.created_at,
  };
}

export function importJobFromRow(row: JobRow): ImportJob {
  return {
    id: row.id,
    kind: row.kind,
    ...(row.original_name === null ? {} : { originalName: row.original_name }),
    ...(row.account_id === null ? {} : { accountId: row.account_id }),
    status: row.status,
    ...(row.error_message === null ? {} : { errorMessage: row.error_message }),
    rowsCount: row.rows_count,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function importRowFromRow(row: RowRow): ImportRow {
  return {
    id: row.id,
    jobId: row.job_id,
    position: row.position,
    date: row.date,
    description: row.description,
    amount: row.amount,
    ...(row.category_id === null ? {} : { categoryId: row.category_id }),
    selected: row.selected,
  };
}

function parse<S extends z.ZodType>(schema: S, value: unknown): z.output<S> {
  const result = schema.safeParse(value);
  if (!result.success) {
    throw new ValidationError(result.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })));
  }
  return result.data;
}

/** Resultado de uma consulta que não pode vir vazia (o erro já foi tratado antes). */
function required<T>(value: T | null | undefined): T {
  if (value === null || value === undefined) throw new Error('O servidor não devolveu o registro gravado.');
  return value;
}

/** `client` é o cliente do `supabase-js` da pessoa logada (o app usa `getSupabase()`; os testes injetam o deles). */
export function createApiAutomationsService(client: SupabaseClient = getSupabase()): AutomationsService {
  const fail = (error: unknown): never => {
    throw toServiceError(error);
  };

  async function readSettings(): Promise<NotificationSettings> {
    const { data, error } = await client.from('notification_settings').select('*').maybeSingle<SettingsRow>();
    if (error) fail(error);
    return data ? settingsFromRow(data) : defaultNotificationSettings();
  }

  async function readJob(id: string): Promise<JobRow> {
    const { data, error } = await client.from('import_jobs').select('*').eq('id', id).maybeSingle<JobRow>();
    if (error) fail(error);
    if (!data) throw new NotFoundError('Importação');
    return data;
  }

  return {
    getSettings: readSettings,

    async updateSettings(patch) {
      const next = mergeNotificationSettings(await readSettings(), patch);
      const { data, error } = await client
        .from('notification_settings')
        .upsert({
          email_enabled: next.emailEnabled,
          telegram_enabled: next.telegramEnabled,
          telegram_chat_id: next.telegramChatId ?? null,
          alerts_enabled: next.alertsEnabled,
          lead_days: next.leadDays,
          alert_hour: next.alertHour,
          ai_tips_enabled: next.aiTipsEnabled,
          yield_enabled: next.yieldEnabled,
        })
        .select('*')
        .single<SettingsRow>();
      if (error) fail(error);
      return settingsFromRow(required(data));
    },

    async listFoxMessages() {
      const { data, error } = await client
        .from('fox_messages')
        .select('*')
        .gt('expires_at', new Date().toISOString())
        .order('created_at', { ascending: false })
        .order('position', { ascending: true })
        .limit(50)
        .overrideTypes<FoxRow[], { merge: false }>();
      if (error) fail(error);
      return (data ?? []).filter((row) => isFoxMessageActive(row.expires_at)).map(foxMessageFromRow);
    },

    async markFoxMessageRead(id) {
      const { data, error } = await client
        .from('fox_messages')
        .update({ read_at: new Date().toISOString() })
        .eq('id', id)
        .select('*')
        .maybeSingle<FoxRow>();
      if (error) fail(error);
      if (!data) throw new NotFoundError('Dica do Fox');
      return foxMessageFromRow(data);
    },

    async listImportJobs() {
      const { data, error } = await client
        .from('import_jobs')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(20)
        .overrideTypes<JobRow[], { merge: false }>();
      if (error) fail(error);
      return (data ?? []).map(importJobFromRow);
    },

    getImportJob: async (id) => importJobFromRow(await readJob(id)),

    async startImport({ file, accountId }) {
      const info = assertStatementFile(file);
      const { data: auth, error: authError } = await client.auth.getSession();
      if (authError) fail(authError);
      const userId = auth.session?.user.id;
      if (userId === undefined) throw new ConflictError('Entre na sua conta para importar um extrato.');

      const id = crypto.randomUUID();
      // O nome no bucket é sempre <user_id>/<job_id>.<ext>: a política do Storage só aceita a própria pasta.
      const path = `${userId}/${id}.${info.extension}`;
      const upload = await client.storage.from(BUCKET).upload(path, file, { contentType: info.contentType });
      if (upload.error) fail(upload.error);

      const { data, error } = await client
        .from('import_jobs')
        .insert({
          id,
          kind: info.kind,
          storage_path: path,
          original_name: file.name.slice(0, 200),
          account_id: accountId ?? null,
        })
        .select('*')
        .single<JobRow>();
      if (error) {
        await client.storage.from(BUCKET).remove([path]); // melhor esforço: não deixa arquivo órfão
        fail(error);
      }
      return importJobFromRow(required(data));
    },

    async retryImport(id) {
      const { data, error } = await client
        .from('import_jobs')
        .update({ status: 'pending' })
        .eq('id', id)
        .eq('status', 'error')
        .select('*')
        .maybeSingle<JobRow>();
      if (error) fail(error);
      if (!data) {
        await readJob(id); // não existe: NotFoundError
        throw new ConflictError('Só dá para tentar de novo uma importação que deu erro.');
      }
      return importJobFromRow(data);
    },

    async removeImport(id) {
      const job = await readJob(id);
      const { error } = await client.from('import_jobs').delete().eq('id', id);
      if (error) fail(error);
      await client.storage.from(BUCKET).remove([job.storage_path]); // melhor esforço
    },

    async listImportRows(jobId) {
      const all: RowRow[] = [];
      for (let from = 0; ; from += PAGE) {
        const { data, error } = await client
          .from('import_rows')
          .select('*')
          .eq('job_id', jobId)
          .order('position', { ascending: true })
          .range(from, from + PAGE - 1)
          .overrideTypes<RowRow[], { merge: false }>();
        if (error) fail(error);
        all.push(...(data ?? []));
        if ((data?.length ?? 0) < PAGE) break;
      }
      return all.map(importRowFromRow);
    },

    async updateImportRow(id, patch) {
      const data = parse(importRowPatchSchema, patch);
      const update: Record<string, unknown> = {};
      if (data.categoryId !== undefined) update.category_id = data.categoryId;
      if (data.description !== undefined) update.description = data.description;
      if (data.selected !== undefined) update.selected = data.selected;
      const query = client.from('import_rows').update(update).eq('id', id).select('*').maybeSingle<RowRow>();
      const { data: row, error } = await query;
      if (error) fail(error);
      if (!row) throw new NotFoundError('Linha do extrato');
      return importRowFromRow(row);
    },

    async setImportRowsSelected(jobId, selected) {
      const { error } = await client.from('import_rows').update({ selected }).eq('job_id', jobId);
      if (error) fail(error);
    },

    async confirmImport(input: ConfirmImportInput): Promise<ImportResult> {
      const data = parse(confirmImportInputSchema, input);
      const response = await client.rpc('confirm_import', {
        p_job_id: data.jobId,
        p_account_id: data.accountId,
        p_payment_method: data.paymentMethod ?? 'pix',
        p_invert_signs: data.invertSigns ?? false,
      });
      if (response.error) fail(response.error);
      const outcome = response.data as ImportResult;
      return { created: outcome.created, skipped: outcome.skipped, ignored: outcome.ignored };
    },
  };
}
