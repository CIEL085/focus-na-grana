/**
 * Encaixe da suíte de contrato (PLANEJAMENTO-FASE-2 §5, item 1).
 *
 * A suíte é escrita UMA vez e roda contra qualquer implementação de `Services` (mock, Supabase). Quem roda dá
 * um `setup` (ver `defineServicesContract` em `./index.ts`) e os testes enxergam o resultado por aqui:
 *
 * - `svc`: as `Services` em teste. É um `let` exportado (ligação viva do ES module): o `beforeEach` da suíte
 *   o atualiza, então os arquivos de teste só importam `svc` e o usam.
 * - `resetSubject('empty')`: para o teste que precisa de uma conta sem dados (ex.: importação).
 * - `contractDescribe`: igual ao `describe`, mas o bloco só é registrado dentro do `describe` de cada
 *   implementação (assim o mesmo arquivo de teste serve a várias implementações).
 */
import type { IsoDate } from '@/types/entities';

import type { Services } from '../types';

/** "Hoje" fixo de todos os testes de contrato (as datas dos testes dependem dele). */
export const CONTRACT_TODAY: IsoDate = '2026-12-10';

/**
 * - `seed`: a conta de teste com os dados fictícios de `generateMockData({ today })` (o mesmo seed do mock).
 * - `empty`: como uma conta recém-criada: sem contas, cartões nem lançamentos (catálogos e configurações podem existir).
 */
export type ContractState = 'seed' | 'empty';

/** O que uma implementação entrega à suíte. */
export interface ContractSubject {
  /** Os serviços em teste. Pode ser um getter: a suíte relê depois de cada `reset`. */
  readonly services: Services;
  /** O "hoje" que a implementação está usando (sempre `CONTRACT_TODAY` nos testes). */
  readonly today: IsoDate;
  /** Deixa a pessoa de teste no estado pedido (padrão `seed`). Roda antes de CADA teste. */
  reset(state?: ContractState): Promise<void>;
  /** Limpeza no fim (ex.: apagar as pessoas de teste do Supabase). */
  teardown?(): Promise<void>;
}

export type ContractSetup = () => ContractSubject | Promise<ContractSubject>;

/** As `Services` em teste (ligação viva: atualizada antes de cada teste por `bindSubject`). */
export let svc: Services;
let current: ContractSubject | undefined;

export function bindSubject(subject: ContractSubject): void {
  current = subject;
  svc = subject.services;
}

export function currentSubject(): ContractSubject {
  if (!current) throw new Error('Suíte de contrato sem implementação: use defineServicesContract(nome, setup).');
  return current;
}

/** Volta a conta de teste ao estado pedido no meio de um teste e atualiza `svc`. */
export async function resetSubject(state: ContractState = 'seed'): Promise<void> {
  const subject = currentSubject();
  await subject.reset(state);
  svc = subject.services;
}

type Block = [title: string, body: () => void];
export const registry: Block[] = [];

/** Use no lugar de `describe` nos arquivos `*.contract.ts`. */
export function contractDescribe(title: string, body: () => void): void {
  registry.push([title, body]);
}
