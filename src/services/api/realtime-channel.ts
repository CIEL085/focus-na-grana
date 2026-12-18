/**
 * Realtime (Etapa 4): avisa quando algo mudou nas tabelas da pessoa, em outra aba ou aparelho, para o app
 * recarregar os dados (a camada de queries invalida o cache). Alterar no celular aparece no computador sem recarregar.
 *
 * - Um canal só, `postgres_changes` em todas as tabelas da pessoa (estão na publicação `supabase_realtime`).
 * - INSERT e UPDATE chegam filtrados por `user_id=eq.<id>`. O Realtime não filtra DELETE
 *   (o evento traz só a chave primária): por isso há um segundo vínculo, sem filtro, só para exclusões. Ele só serve
 *   para recarregar; nenhum dado do evento é lido.
 * - Os avisos vêm com debounce: uma gravação grande (12 recorrências, importação) dispara um único recarregamento.
 * - Se a conexão cair, tenta de novo (2 s, 5 s, 15 s, 30 s...) e, ao voltar, recarrega tudo (pode ter perdido eventos).
 *   Também recarrega quando o navegador volta a ficar online ou a aba volta ao primeiro plano depois de um tempo.
 * - Ao sair (retorno da função) cancela timers, ouvintes, o canal e a escuta do login. Sem sessão, não assina nada;
 *   entrar ou sair da conta refaz ou derruba o canal sozinho.
 */
import { getSupabase } from './client';

/**
 * Tabelas da pessoa na publicação `supabase_realtime`. Ficam de fora `notifications` (o app não a mostra) e `profiles`
 * e `notification_settings` (a chave é o id da pessoa e o DELETE do Realtime não passa pela RLS; ver
 * `20261217500000_seguranca_revisao.sql`). Assinar tabela fora da publicação derruba o canal inteiro.
 */
export const REALTIME_TABLES = [
  'accounts',
  'cards',
  'card_rules',
  'categories',
  'tags',
  'debts',
  'transactions',
  'transaction_tags',
  'investments',
  'goals',
  'goal_investments',
  'goal_contributions',
  'transfers',
  'balance_adjustments',
  'invoice_payments',
  'fox_messages',
  'import_jobs',
  'import_rows',
] as const;

interface ChannelLike {
  on(
    type: 'postgres_changes',
    filter: { event: string; schema: string; table: string; filter?: string },
    callback: () => void,
  ): ChannelLike;
  subscribe(callback: (status: string) => void): ChannelLike;
}

interface SessionLike {
  user: { id: string };
}

/** O pedaço do cliente do `supabase-js` que usamos (permite testar com um cliente falso). */
export interface RealtimeClientLike {
  channel(name: string): ChannelLike;
  removeChannel(channel: ChannelLike): unknown;
  auth: {
    onAuthStateChange(callback: (event: string, session: SessionLike | null) => void): {
      data: { subscription: { unsubscribe(): void } };
    };
  };
}

export interface RealtimeOptions {
  client?: RealtimeClientLike;
  /** Espera depois do último evento antes de avisar (padrão 300 ms). */
  debounceMs?: number;
  /** Pausas entre as tentativas de reconectar; a última se repete. */
  retryDelaysMs?: readonly number[];
  /** Quanto tempo a aba precisa ficar escondida para recarregar ao voltar (padrão 30 s). */
  hiddenReloadMs?: number;
  /** `window` e `document` (injetáveis nos testes). */
  window?: EventTarget | undefined;
  document?: (EventTarget & { visibilityState: string }) | undefined;
  now?: () => number;
}

const DEFAULT_RETRY_MS = [2_000, 5_000, 15_000, 30_000] as const;
const FAILED_STATUSES = new Set(['CHANNEL_ERROR', 'TIMED_OUT', 'CLOSED']);

export function subscribeToRealtimeChanges(onChange: () => void, options: RealtimeOptions = {}): () => void {
  const client = options.client ?? (getSupabase() as unknown as RealtimeClientLike);
  const debounceMs = options.debounceMs ?? 300;
  const retryDelays = options.retryDelaysMs ?? DEFAULT_RETRY_MS;
  const hiddenReloadMs = options.hiddenReloadMs ?? 30_000;
  const win = 'window' in options ? options.window : typeof window === 'undefined' ? undefined : window;
  const doc = 'document' in options ? options.document : typeof document === 'undefined' ? undefined : document;
  const now = options.now ?? Date.now;

  let disposed = false;
  let userId: string | null = null;
  let channel: ChannelLike | null = null;
  let status: 'idle' | 'subscribed' | 'down' = 'idle';
  let attempt = 0;
  let debounceTimer: ReturnType<typeof setTimeout> | undefined;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let hiddenAt: number | null = null;

  const notify = (): void => {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      if (!disposed) onChange();
    }, debounceMs);
  };

  const closeChannel = (): void => {
    clearTimeout(retryTimer);
    retryTimer = undefined;
    if (channel) void client.removeChannel(channel);
    channel = null;
  };

  const open = (): void => {
    closeChannel();
    if (disposed || userId === null) return;
    const id = userId;
    let next = client.channel(`fng-sync-${id}`);
    for (const table of REALTIME_TABLES) {
      next = next
        .on('postgres_changes', { event: '*', schema: 'public', table, filter: `user_id=eq.${id}` }, notify)
        .on('postgres_changes', { event: 'DELETE', schema: 'public', table }, notify);
    }
    channel = next.subscribe((state) => {
      if (disposed || channel !== next) return;
      if (state === 'SUBSCRIBED') {
        const wasDown = status === 'down';
        status = 'subscribed';
        attempt = 0;
        if (wasDown) notify(); // pode ter perdido eventos enquanto estava fora
      } else if (FAILED_STATUSES.has(state)) {
        status = 'down';
        scheduleRetry();
      }
    });
  };

  function scheduleRetry(): void {
    if (disposed || retryTimer !== undefined) return;
    const delay = retryDelays[Math.min(attempt, retryDelays.length - 1)] ?? 30_000;
    attempt += 1;
    retryTimer = setTimeout(() => {
      retryTimer = undefined;
      open();
    }, delay);
  }

  const auth = client.auth.onAuthStateChange((_event, session) => {
    const nextId = session?.user.id ?? null;
    if (nextId === userId) return; // renovação do token: o supabase-js já atualiza o canal
    userId = nextId;
    status = 'idle';
    attempt = 0;
    // Fora do callback do login: o supabase-js não gosta de chamadas dentro dele.
    setTimeout(() => {
      if (disposed) return;
      if (userId === null) closeChannel();
      else open();
    }, 0);
  });

  const onOnline = (): void => {
    if (disposed) return;
    notify(); // ficou fora do ar: recarrega
    if (status === 'down' && userId !== null) open(); // não espera o próximo timer
  };
  const onOffline = (): void => {
    if (status === 'subscribed') status = 'down'; // ao voltar, o SUBSCRIBED dispara o recarregamento
  };
  const onVisibility = (): void => {
    if (doc === undefined) return;
    if (doc.visibilityState === 'hidden') {
      hiddenAt = now();
    } else if (hiddenAt !== null) {
      const away = now() - hiddenAt;
      hiddenAt = null;
      if (away >= hiddenReloadMs) notify();
    }
  };
  win?.addEventListener('online', onOnline);
  win?.addEventListener('offline', onOffline);
  doc?.addEventListener('visibilitychange', onVisibility);

  return () => {
    disposed = true;
    clearTimeout(debounceTimer);
    closeChannel();
    auth.data.subscription.unsubscribe();
    win?.removeEventListener('online', onOnline);
    win?.removeEventListener('offline', onOffline);
    doc?.removeEventListener('visibilitychange', onVisibility);
  };
}
