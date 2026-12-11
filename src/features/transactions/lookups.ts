/** Nomes e cores dos ids de um lançamento (categoria, tags, conta, cartão). */
import { useAccounts, useCards, useCategories, useTags } from '@/services/queries';
import type { Account, Card, Category, Tag, Transaction } from '@/types/entities';

import { PAYMENT_LABEL } from './transaction-view';

export interface Lookups {
  categories: Map<string, Category>;
  tags: Map<string, Tag>;
  accounts: Map<string, Account>;
  cards: Map<string, Card>;
}

/** Nomes e cores para mostrar lançamentos (inclui arquivados: o histórico continua legível). */
export function useLookups(): Lookups {
  const categories = useCategories({ includeArchived: true });
  const tags = useTags();
  const accounts = useAccounts({ includeArchived: true });
  const cards = useCards();
  const byId = <T extends { id: string }>(list: readonly T[] | undefined) =>
    new Map((list ?? []).map((x) => [x.id, x]));
  return {
    categories: byId(categories.data),
    tags: byId(tags.data),
    accounts: byId(accounts.data),
    cards: byId(cards.data),
  };
}

/** "Pix · Conta corrente" ou "Crédito · Aurora final 1234". */
export function paymentText(tx: Transaction, lookups: Lookups): string {
  if (tx.paymentMethod === 'credit') {
    const card = tx.cardId ? lookups.cards.get(tx.cardId) : undefined;
    return card ? `${card.nickname} ·· ${card.last4}` : 'Crédito';
  }
  const account = tx.accountId ? lookups.accounts.get(tx.accountId) : undefined;
  return account ? `${PAYMENT_LABEL[tx.paymentMethod]} · ${account.name}` : PAYMENT_LABEL[tx.paymentMethod];
}
