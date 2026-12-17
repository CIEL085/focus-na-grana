/** Roda a suíte de contrato (`src/services/contract`) contra o mock. Faz parte do `npm test`. */
import { CONTRACT_TODAY, defineServicesContract, emptyAppData } from '../contract';
import { generateMockData } from '@/mocks/generator';

import { createMockServices, resetMockAutomations } from './index';
import { configureMock, type StorageLike, writeState } from './store';

function memoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => void map.set(key, value),
    removeItem: (key) => void map.delete(key),
  };
}

defineServicesContract('mock', () => ({
  services: createMockServices(),
  today: CONTRACT_TODAY,
  reset: (state = 'seed') => {
    // Armazenamento novo e vazio: o seed é gerado sozinho na primeira leitura.
    resetMockAutomations();
    configureMock({ latencyMs: 0, storage: memoryStorage(), today: () => CONTRACT_TODAY });
    if (state === 'empty') writeState(emptyAppData(generateMockData({ today: CONTRACT_TODAY })));
    return Promise.resolve();
  },
}));
