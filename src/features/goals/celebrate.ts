const CONFETTI_TOKENS = ['--brand-500', '--brand-200', '--success', '--info', '--warning'];

/** Confete de conquista (marco ou meta concluída). Quem chama já conferiu a animação reduzida. */
export async function fireConfetti(big: boolean): Promise<void> {
  const { default: confetti } = await import('canvas-confetti');
  const css = getComputedStyle(document.documentElement);
  const colors = CONFETTI_TOKENS.map((token) => css.getPropertyValue(token).trim()).filter((c) => c !== '');
  const base = { colors, disableForReducedMotion: true, zIndex: 60 };
  if (!big) {
    void confetti({ ...base, particleCount: 70, spread: 60, origin: { y: 0.65 } });
    return;
  }
  void confetti({ ...base, particleCount: 160, spread: 100, startVelocity: 45, origin: { y: 0.6 } });
  void confetti({ ...base, particleCount: 60, angle: 60, spread: 55, origin: { x: 0, y: 0.7 } });
  void confetti({ ...base, particleCount: 60, angle: 120, spread: 55, origin: { x: 1, y: 0.7 } });
}
