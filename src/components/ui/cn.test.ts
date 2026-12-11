import { describe, expect, it } from 'vitest';

import { cn } from './cn';

describe('cn com os tokens do projeto', () => {
  it('text-base (tamanho) convive com uma cor de texto', () => {
    expect(cn('text-base', 'text-primary')).toBe('text-base text-primary');
    expect(cn('text-base', 'text-danger-text')).toBe('text-base text-danger-text');
  });

  it('duas cores de texto: a última vence', () => {
    expect(cn('text-muted', 'text-success-text')).toBe('text-success-text');
  });

  it('bg-canvas e bg-scrim são cores de fundo', () => {
    expect(cn('bg-surface', 'bg-canvas')).toBe('bg-canvas');
    expect(cn('bg-canvas/80', 'bg-scrim')).toBe('bg-scrim');
  });
});
