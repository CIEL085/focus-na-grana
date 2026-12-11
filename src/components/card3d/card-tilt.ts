/** Inclinação máxima do cartão, em graus. */
export const MAX_TILT_DEG = 12;

export interface CardTilt {
  /** Rotação em X (graus): ponteiro em cima inclina o topo para trás. */
  rotateX: number;
  /** Rotação em Y (graus): ponteiro à direita inclina a direita para trás. */
  rotateY: number;
  /** Posição do reflexo, em % da largura/altura (0–100). */
  glareX: number;
  glareY: number;
}

export const RESTING_TILT: CardTilt = { rotateX: 0, rotateY: 0, glareX: 50, glareY: 30 };

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/**
 * Inclinação a partir da posição do ponteiro (mouse ou dedo) relativa à caixa do cartão.
 * Fora da caixa satura na borda, para o arraste com o dedo não "virar" o cartão.
 */
export function tiltFromPointer(
  pointerX: number,
  pointerY: number,
  box: { left: number; top: number; width: number; height: number },
  maxDeg = MAX_TILT_DEG,
): CardTilt {
  if (box.width <= 0 || box.height <= 0) return RESTING_TILT;
  const px = clamp01((pointerX - box.left) / box.width);
  const py = clamp01((pointerY - box.top) / box.height);
  return {
    rotateX: round2((0.5 - py) * 2 * maxDeg),
    rotateY: round2((px - 0.5) * 2 * maxDeg),
    glareX: round2(px * 100),
    glareY: round2(py * 100),
  };
}

const round2 = (v: number) => Math.round(v * 100) / 100 + 0;
