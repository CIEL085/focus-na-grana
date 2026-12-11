import { describe, expect, it } from 'vitest';

import { CARD_INK, CARD_TEXTURES } from './card-textures';
import { RESTING_TILT, tiltFromPointer } from './card-tilt';

const box = { left: 100, top: 50, width: 200, height: 100 };

describe('tiltFromPointer', () => {
  it('fica reto com o ponteiro no centro', () => {
    expect(tiltFromPointer(200, 100, box)).toEqual({ rotateX: 0, rotateY: 0, glareX: 50, glareY: 50 });
  });

  it('inclina até o máximo nos cantos', () => {
    expect(tiltFromPointer(300, 50, box, 10)).toEqual({ rotateX: 10, rotateY: 10, glareX: 100, glareY: 0 });
    expect(tiltFromPointer(100, 150, box, 10)).toEqual({ rotateX: -10, rotateY: -10, glareX: 0, glareY: 100 });
  });

  it('satura fora da caixa (arraste com o dedo)', () => {
    expect(tiltFromPointer(900, -400, box, 10)).toEqual(tiltFromPointer(300, 50, box, 10));
  });

  it('caixa vazia devolve o repouso', () => {
    expect(tiltFromPointer(10, 10, { left: 0, top: 0, width: 0, height: 0 })).toEqual(RESTING_TILT);
  });
});

// Contraste WCAG entre a tinta e CADA cor sólida do fundo da textura (sobreposições translúcidas ficam de fora)
function luminance(hex: string): number {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

describe('texturas do cartão', () => {
  it.each(Object.entries(CARD_TEXTURES))('%s tem tinta com contraste AA em todo o fundo', (_name, art) => {
    const stops = art.background.match(/#[0-9a-f]{6}/gi) ?? [];
    expect(stops.length).toBeGreaterThan(0);
    for (const stop of stops) expect(contrast(CARD_INK[art.ink].color, stop)).toBeGreaterThanOrEqual(4.5);
  });
});
