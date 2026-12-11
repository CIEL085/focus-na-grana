import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { watchLocalDate } from './misc';

describe('watchLocalDate', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('avisa quando a data local muda: a cada minuto e ao voltar o foco ou a aba', () => {
    let today = '2026-12-31';
    const onChange = vi.fn();
    const win = new EventTarget();
    const doc = new EventTarget();
    const stop = watchLocalDate(onChange, { window: win, document: doc, today: () => today });

    vi.advanceTimersByTime(60_000);
    win.dispatchEvent(new Event('focus'));
    expect(onChange).not.toHaveBeenCalled();

    today = '2027-01-01';
    doc.dispatchEvent(new Event('visibilitychange'));
    expect(onChange).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(60_000);
    expect(onChange).toHaveBeenCalledTimes(1); // mesma data: não repete

    today = '2027-01-02';
    vi.advanceTimersByTime(60_000);
    expect(onChange).toHaveBeenCalledTimes(2);

    stop();
    today = '2027-01-03';
    vi.advanceTimersByTime(60_000);
    win.dispatchEvent(new Event('focus'));
    expect(onChange).toHaveBeenCalledTimes(2);
  });
});
