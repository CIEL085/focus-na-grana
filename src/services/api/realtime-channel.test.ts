import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { REALTIME_TABLES, subscribeToRealtimeChanges, type RealtimeClientLike } from './realtime-channel';

interface Binding {
  filter: { event: string; table: string; filter?: string };
  callback: () => void;
}

/** Cliente falso: guarda os vínculos do canal e deixa o teste disparar eventos e estados. */
function fakeClient(initialUser: string | null = 'user-1') {
  const channels: FakeChannel[] = [];
  const removed: unknown[] = [];
  let authCallback: ((event: string, session: { user: { id: string } } | null) => void) | undefined;
  const unsubscribeAuth = vi.fn();

  class FakeChannel {
    bindings: Binding[] = [];
    statusCallback: ((status: string) => void) | undefined;
    name: string;
    constructor(name: string) {
      this.name = name;
    }
    on(_type: 'postgres_changes', filter: Binding['filter'], callback: () => void) {
      this.bindings.push({ filter, callback });
      return this;
    }
    subscribe(callback: (status: string) => void) {
      this.statusCallback = callback;
      return this;
    }
    emit(table: string, event = 'INSERT') {
      for (const b of this.bindings)
        if (b.filter.table === table && (b.filter.event === '*' || b.filter.event === event)) b.callback();
    }
  }

  const client: RealtimeClientLike = {
    channel(name) {
      const channel = new FakeChannel(name);
      channels.push(channel);
      return channel;
    },
    removeChannel(channel) {
      removed.push(channel);
    },
    auth: {
      onAuthStateChange(callback) {
        authCallback = callback;
        queueMicrotask(() => {
          callback('INITIAL_SESSION', initialUser === null ? null : { user: { id: initialUser } });
        });
        return { data: { subscription: { unsubscribe: unsubscribeAuth } } };
      },
    },
  };
  return {
    client,
    channels,
    removed,
    unsubscribeAuth,
    signIn: (id: string | null) => {
      authCallback?.('SIGNED_IN', id === null ? null : { user: { id } });
    },
  };
}

class FakeWindow extends EventTarget {}

function channelAt<T>(list: T[], index: number): T {
  const found = list[index];
  if (found === undefined) throw new Error(`Sem canal ${index}`);
  return found;
}

/** Deixa o login inicial e o `setTimeout(0)` de abertura do canal rodarem. */
async function settle() {
  await vi.advanceTimersByTimeAsync(1);
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('subscribeToRealtimeChanges', () => {
  it('abre um canal só, com as tabelas da pessoa filtradas por user_id e as exclusões sem filtro', async () => {
    const f = fakeClient('user-1');
    const stop = subscribeToRealtimeChanges(vi.fn(), { client: f.client, window: undefined, document: undefined });
    await settle();

    expect(f.channels).toHaveLength(1);
    const { bindings } = channelAt(f.channels, 0);
    expect(bindings).toHaveLength(REALTIME_TABLES.length * 2);
    const tx = bindings.filter((b) => b.filter.table === 'transactions').map((b) => b.filter);
    expect(tx).toContainEqual({ event: '*', schema: 'public', table: 'transactions', filter: 'user_id=eq.user-1' });
    expect(tx).toContainEqual({ event: 'DELETE', schema: 'public', table: 'transactions' });
    // Fora da publicação (revisão de segurança): assinar derrubaria o canal inteiro.
    expect(bindings.some((b) => b.filter.table === 'profiles' || b.filter.table === 'notification_settings')).toBe(
      false,
    );
    for (const b of bindings.filter((x) => x.filter.event === 'DELETE')) expect(b.filter.filter).toBeUndefined();
    stop();
  });

  it('junta uma rajada de eventos em um único aviso (debounce)', async () => {
    const f = fakeClient();
    const onChange = vi.fn();
    const stop = subscribeToRealtimeChanges(onChange, {
      client: f.client,
      debounceMs: 300,
      window: undefined,
      document: undefined,
    });
    await settle();
    const channel = channelAt(f.channels, 0);

    for (let i = 0; i < 12; i++) channel.emit('transactions');
    channel.emit('accounts', 'DELETE');
    expect(onChange).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(299);
    expect(onChange).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2);
    expect(onChange).toHaveBeenCalledTimes(1);
    stop();
  });

  it('sem sessão não assina nada; ao entrar abre o canal e ao sair fecha', async () => {
    const f = fakeClient(null);
    const stop = subscribeToRealtimeChanges(vi.fn(), { client: f.client, window: undefined, document: undefined });
    await settle();
    expect(f.channels).toHaveLength(0);

    f.signIn('user-2');
    await settle();
    expect(f.channels).toHaveLength(1);
    expect(channelAt(f.channels, 0).name).toContain('user-2');

    f.signIn(null);
    await settle();
    expect(f.removed).toEqual([f.channels[0]]);
    stop();
  });

  it('renovar o token (mesma pessoa) não refaz o canal; trocar de pessoa refaz', async () => {
    const f = fakeClient('user-1');
    const stop = subscribeToRealtimeChanges(vi.fn(), { client: f.client, window: undefined, document: undefined });
    await settle();
    f.signIn('user-1');
    await settle();
    expect(f.channels).toHaveLength(1);
    f.signIn('user-9');
    await settle();
    expect(f.channels).toHaveLength(2);
    expect(f.removed).toHaveLength(1);
    stop();
  });

  it('se o canal cai, tenta de novo com pausa crescente e, ao reconectar, recarrega', async () => {
    const f = fakeClient();
    const onChange = vi.fn();
    const stop = subscribeToRealtimeChanges(onChange, {
      client: f.client,
      retryDelaysMs: [1000, 5000],
      debounceMs: 100,
      window: undefined,
      document: undefined,
    });
    await settle();
    channelAt(f.channels, 0).statusCallback?.('SUBSCRIBED');
    await vi.advanceTimersByTimeAsync(200);
    expect(onChange).not.toHaveBeenCalled(); // primeira conexão não recarrega

    channelAt(f.channels, 0).statusCallback?.('CHANNEL_ERROR');
    await vi.advanceTimersByTimeAsync(999);
    expect(f.channels).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(2);
    expect(f.channels).toHaveLength(2); // 1ª tentativa
    channelAt(f.channels, 1).statusCallback?.('TIMED_OUT');
    await vi.advanceTimersByTimeAsync(4999);
    expect(f.channels).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(2);
    expect(f.channels).toHaveLength(3); // 2ª, com a pausa maior

    channelAt(f.channels, 2).statusCallback?.('SUBSCRIBED');
    await vi.advanceTimersByTimeAsync(150);
    expect(onChange).toHaveBeenCalledTimes(1);
    stop();
  });

  it('ao voltar a ficar online recarrega; ao ficar offline e reconectar o canal, também', async () => {
    const f = fakeClient();
    const onChange = vi.fn();
    const win = new FakeWindow();
    const stop = subscribeToRealtimeChanges(onChange, {
      client: f.client,
      debounceMs: 50,
      window: win,
      document: undefined,
    });
    await settle();
    channelAt(f.channels, 0).statusCallback?.('SUBSCRIBED');

    win.dispatchEvent(new Event('offline'));
    win.dispatchEvent(new Event('online'));
    await vi.advanceTimersByTimeAsync(100);
    expect(onChange).toHaveBeenCalledTimes(1);
    stop();
  });

  it('aba escondida por tempo suficiente recarrega ao voltar; por pouco tempo, não', async () => {
    const f = fakeClient();
    const onChange = vi.fn();
    const doc = Object.assign(new EventTarget(), { visibilityState: 'visible' });
    let clock = 0;
    const stop = subscribeToRealtimeChanges(onChange, {
      client: f.client,
      debounceMs: 10,
      hiddenReloadMs: 30_000,
      window: undefined,
      document: doc,
      now: () => clock,
    });
    await settle();
    const toggle = (state: string, at: number) => {
      clock = at;
      doc.visibilityState = state;
      doc.dispatchEvent(new Event('visibilitychange'));
    };
    toggle('hidden', 0);
    toggle('visible', 5_000);
    await vi.advanceTimersByTimeAsync(50);
    expect(onChange).not.toHaveBeenCalled();
    toggle('hidden', 10_000);
    toggle('visible', 60_000);
    await vi.advanceTimersByTimeAsync(50);
    expect(onChange).toHaveBeenCalledTimes(1);
    stop();
  });

  it('ao sair fecha o canal, para a escuta do login e não avisa mais', async () => {
    const f = fakeClient();
    const onChange = vi.fn();
    const win = new FakeWindow();
    const stop = subscribeToRealtimeChanges(onChange, {
      client: f.client,
      debounceMs: 100,
      window: win,
      document: undefined,
    });
    await settle();
    const channel = channelAt(f.channels, 0);
    channel.statusCallback?.('CHANNEL_ERROR'); // há um timer de nova tentativa pendente
    channel.emit('transactions'); // e um aviso pendente

    stop();
    expect(f.removed).toEqual([channel]);
    expect(f.unsubscribeAuth).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(onChange).not.toHaveBeenCalled();
    expect(f.channels).toHaveLength(1); // a nova tentativa foi cancelada
    win.dispatchEvent(new Event('online'));
    await vi.advanceTimersByTimeAsync(1_000);
    expect(onChange).not.toHaveBeenCalled();
  });
});
