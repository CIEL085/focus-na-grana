import { describe, expect, it } from 'vitest';

import { FOX_POSES } from './fox-poses';
import { bubbleDurationMs, pickTip, TIPS, tipIntervalMs } from './tips';

describe('tips', () => {
  it('tem frases para os 15 estados, ao menos duas cada, sem duplicatas', () => {
    expect(Object.keys(TIPS).sort()).toEqual(Object.keys(FOX_POSES).sort());
    for (const list of Object.values(TIPS)) {
      expect(list.length).toBeGreaterThanOrEqual(2);
      expect(new Set(list).size).toBe(list.length);
    }
  });

  it('nunca repete a frase anterior em seguida, qualquer que seja o sorteio', () => {
    for (const state of Object.keys(TIPS) as (keyof typeof TIPS)[]) {
      for (const previous of TIPS[state]) {
        for (const r of [0, 0.25, 0.5, 0.99, 1]) {
          expect(pickTip(state, previous, () => r)).not.toBe(previous);
        }
      }
    }
  });

  it('sorteia dentro do banco do estado e aceita anterior nulo', () => {
    expect(TIPS.sad).toContain(pickTip('sad', null, () => 0));
    expect(pickTip('idle', null, () => 0)).toBe(TIPS.idle[0]);
  });

  it('a rotação é mais espaçada em "low" e mais frequente em "high"', () => {
    expect(tipIntervalMs('low')).toBeGreaterThan(tipIntervalMs('normal'));
    expect(tipIntervalMs('normal')).toBeGreaterThan(tipIntervalMs('high'));
    expect(tipIntervalMs('normal')).toBe(10 * 60_000);
  });

  it('o balão dura mais para frases mais longas', () => {
    expect(bubbleDurationMs('a'.repeat(100))).toBeGreaterThan(bubbleDurationMs('a'));
  });
});
