import { afterEach, describe, expect, it, vi } from 'vitest';

import { getOnlineSnapshot } from './use-online-status';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('getOnlineSnapshot', () => {
  it('segue navigator.onLine e, sem a API, supõe que há conexão', () => {
    vi.stubGlobal('navigator', { onLine: false });
    expect(getOnlineSnapshot()).toBe(false);
    vi.stubGlobal('navigator', { onLine: true });
    expect(getOnlineSnapshot()).toBe(true);
    vi.stubGlobal('navigator', {});
    expect(getOnlineSnapshot()).toBe(true);
    vi.stubGlobal('navigator', undefined);
    expect(getOnlineSnapshot()).toBe(true);
  });
});
