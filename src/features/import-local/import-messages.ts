import { messageOf } from '@/features/customize/customize-view';
import { ConflictError } from '@/services/errors';

/** Mensagem de erro com o que fazer, no caso de a conta já ter dados. */
export function importErrorMessage(error: unknown): string {
  if (error instanceof ConflictError) {
    return `${error.message} Seus dados deste navegador continuam aqui, nada foi apagado. Para enviar, use uma conta nova (sem contas, cartões nem lançamentos).`;
  }
  return messageOf(error);
}
