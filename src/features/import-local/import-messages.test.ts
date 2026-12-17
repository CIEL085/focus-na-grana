import { describe, expect, it } from 'vitest';

import { ConflictError, ValidationError } from '@/services/errors';
import { IMPORT_CONFLICT_MESSAGE } from '@/services/mock/simple';

import { importErrorMessage } from './import-messages';

describe('importErrorMessage', () => {
  it('conta que já tem dados: explica o motivo e garante que nada foi apagado', () => {
    const text = importErrorMessage(new ConflictError(IMPORT_CONFLICT_MESSAGE));
    expect(text).toContain('Sua conta já tem dados. A importação só funciona numa conta vazia.');
    expect(text).toContain('nada foi apagado');
  });

  it('outros erros do serviço mostram a própria mensagem; o resto, uma mensagem genérica', () => {
    expect(importErrorMessage(new ValidationError([{ path: 'x', message: 'Dados inválidos.' }]))).toBe(
      'Dados inválidos.',
    );
    expect(importErrorMessage(new Error('boom'))).toContain('Tente de novo');
  });
});
