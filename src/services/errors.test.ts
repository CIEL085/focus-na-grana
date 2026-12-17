import { afterEach, describe, expect, it, vi } from 'vitest';

import { isNetworkFailure, OFFLINE_MESSAGE, PersistenceError } from './errors';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('PersistenceError', () => {
  it('tem a mensagem do armazenamento por padrão e a de "sem conexão" no helper offline', () => {
    expect(new PersistenceError().message).toContain('armazenamento do navegador');
    const offline = PersistenceError.offline();
    expect(offline).toBeInstanceOf(PersistenceError);
    expect(offline.code).toBe('persistence');
    expect(offline.message).toBe('Sem conexão: a alteração não foi salva.');
    expect(OFFLINE_MESSAGE).toBe(offline.message);
  });
});

describe('isNetworkFailure', () => {
  it('reconhece falha de rede e erro de servidor', () => {
    expect(isNetworkFailure(new TypeError('Failed to fetch'))).toBe(true);
    expect(isNetworkFailure({ message: 'TypeError: NetworkError when attempting to fetch resource.' })).toBe(true);
    expect(isNetworkFailure({ message: 'Load failed' })).toBe(true);
    expect(isNetworkFailure({ name: 'AuthRetryableFetchError', message: 'x' })).toBe(true);
    expect(isNetworkFailure({ status: 0 })).toBe(true);
    expect(isNetworkFailure({ status: 503 })).toBe(true);
  });

  it('não confunde erro de regra de negócio com rede', () => {
    expect(isNetworkFailure({ status: 400, code: '23505', message: 'duplicate key' })).toBe(false);
    expect(isNetworkFailure({ code: 'PGRST116', message: 'no rows' })).toBe(false);
    expect(isNetworkFailure(null)).toBe(false);
    expect(isNetworkFailure('texto')).toBe(false);
  });

  it('navegador offline conta como falha de rede', () => {
    vi.stubGlobal('navigator', { onLine: false });
    expect(isNetworkFailure({ status: 400 })).toBe(true);
  });
});
