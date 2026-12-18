import type { AppData } from '@/types/entities';

/**
 * Tira os dados da pessoa (contas, cartões, lançamentos...) e deixa só o que uma conta nova já tem:
 * categorias, tags, dicas e configurações. É o estado "vazio" da suíte de contrato.
 */
export function emptyAppData(base: AppData): AppData {
  return {
    ...base,
    accounts: [],
    cards: [],
    transactions: [],
    debts: [],
    investments: [],
    goals: [],
    goalContributions: [],
    transfers: [],
    balanceAdjustments: [],
    invoicePayments: [],
  };
}
