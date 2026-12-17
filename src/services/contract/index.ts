/**
 * Suíte de contrato dos serviços (PLANEJAMENTO-FASE-2 §5, item 1): o mesmo comportamento e os mesmos erros em
 * toda implementação de `Services`.
 *
 * Como plugar uma implementação (um arquivo de teste por implementação):
 *
 *   defineServicesContract('minha implementação', async () => ({
 *     services,                      // as `Services` em teste
 *     today: CONTRACT_TODAY,         // a implementação precisa usar este "hoje"
 *     reset: async (state = 'seed') => { ... },  // deixa a pessoa de teste com o seed ou vazia
 *     teardown: async () => { ... }, // opcional
 *   }));
 *
 * Exemplos: `src/services/mock/contract.test.ts` (roda no `npm test`) e `src/services/api/contract.db.spec.ts`
 * (Supabase, roda com `npm run test:db`). Os testes só usam `services.*` (nunca o estado interno): os dados
 * de cenário vêm do seed (`generateMockData`) ou são montados pelos próprios serviços.
 */
import { afterAll, beforeAll, beforeEach, describe } from 'vitest';

import { bindSubject, currentSubject, registry, type ContractSetup } from './runtime';
import './automations.contract';
import './correcoes-lancamentos.contract';
import './import.contract';
import './regras.contract';
import './services.contract';

export { CONTRACT_TODAY, type ContractSetup, type ContractState, type ContractSubject } from './runtime';
export { emptyAppData } from './empty-app-data';

export function defineServicesContract(name: string, setup: ContractSetup): void {
  describe(`contrato de serviços (${name})`, () => {
    beforeAll(async () => {
      bindSubject(await setup());
    });
    beforeEach(async () => {
      const subject = currentSubject();
      await subject.reset('seed');
      bindSubject(subject);
    });
    afterAll(async () => {
      await currentSubject().teardown?.();
    });
    for (const [title, body] of registry) describe(title, body);
  });
}
