# Agente `contrato` (Fase 2, Etapas 3 e 4)

Branch `feat/fase-2-contrato`. Três entregas: a suíte de contrato dos serviços, `data.importAppData` e o aviso de
"sem conexão".

## 1. Suíte de contrato parametrizada

**Por quê.** O critério de pronto da Fase 2 é "mesmo comportamento, mesmos erros" no mock e no Supabase. Os ~110
testes de serviços eram do mock; agora são escritos uma vez e rodam em qualquer implementação de `Services`.

**Arquivos (`src/services/contract/`)**

| Arquivo                             | O que é                                                                                     |
| ----------------------------------- | ------------------------------------------------------------------------------------------- |
| `index.ts`                          | `defineServicesContract(nome, setup)` e re-exporta `CONTRACT_TODAY`, `emptyAppData`, tipos. |
| `runtime.ts`                        | Encaixe: `svc` (ligação viva), `resetSubject`, `contractDescribe`, tipos `ContractSubject`. |
| `services.contract.ts`              | Era `mock/services.test.ts` (`git mv`).                                                     |
| `regras.contract.ts`                | Era `mock/regras.test.ts` (`git mv`).                                                       |
| `correcoes-lancamentos.contract.ts` | Era `mock/correcoes-lancamentos.test.ts` (`git mv`).                                        |
| `import.contract.ts`                | Testes novos de `data.importAppData`.                                                       |
| `empty-app-data.ts`                 | `emptyAppData(seed)`: o seed sem contas, cartões, lançamentos etc. (estado "conta vazia").  |

**Como plugar uma implementação** (um arquivo de teste por implementação):

```ts
defineServicesContract('minha implementação', async () => ({
  services, // as `Services` em teste (pode ser um getter)
  today: CONTRACT_TODAY, // '2026-12-10': a implementação PRECISA usar este "hoje"
  reset: async (state = 'seed') => {}, // deixa a pessoa de teste com o seed ou vazia; roda antes de CADA teste
  teardown: async () => {}, // opcional
}));
```

- `'seed'` = `generateMockData({ today: CONTRACT_TODAY })`: os ids (`ACC`, `CARD`, `GOAL`...) são UUIDs fixos, e os
  testes dependem deles e dos valores do seed. `'empty'` = conta sem contas/cartões/lançamentos.
- Os testes só usam `services.*`. Onde antes liam o estado interno (`readState()`), agora usam
  `svc.data.exportAll()`. Nada de `localStorage` na suíte.
- Os arquivos `*.contract.ts` usam `contractDescribe` (import com alias `describe`): os blocos ficam registrados e
  só viram `describe` dentro do `describe` de cada implementação. Por isso o diff dos três arquivos movidos é
  pequeno (rename detectável pelo git) e dá para rodar duas implementações no mesmo processo.

**Runners**

- Mock: `src/services/mock/contract.test.ts`, dentro do `npm test`. `reset` = `configureMock` com armazenamento novo
  (o seed nasce na primeira leitura); `'empty'` grava `emptyAppData(seed)`.
- Supabase: `src/services/api/contract.db.spec.ts` + `src/services/api/test-support.ts` +
  `vitest.db.config.ts`. O sufixo `.spec.ts` não entra no `include` do `vite.config.ts`, então não roda no
  `npm test`. `describe.skipIf` pula tudo (101 testes) sem `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` e
  `SUPABASE_SERVICE_ROLE_KEY` no ambiente.
  - `createTestUsers()` cria duas pessoas pelo admin API (e-mail `fng-teste-*@example.com`, senha aleatória só em
    memória, nada é impresso), faz login e devolve `{ a, b, admin, cleanup }`, cada pessoa com seu cliente logado
    (RLS vale). `cleanup()` apaga as pessoas (cascata).
  - `wipeUserData(admin, userId)`: apaga as linhas da pessoa, tabela por tabela, dos filhos para os pais. A lista
    `USER_TABLES_CHILDREN_FIRST` foi escrita a partir do §3.2 do planejamento: **conferir com as migrations do
    `banco`** (marcado com `shortcut:`).
  - `reset('seed')` = `wipeUserData` + `services.data.importAppData(seed)`. Ou seja, o runner do Supabase só
    funciona depois que a RPC `import_app_data` existir.

**O que o agente `api` precisa fazer**

1. `src/services/api/index.ts` exportando `createApiServices({ client, today })`: `client` é o cliente `supabase-js`
   da pessoa logada (o runner passa o dele; no app é `getSupabase()`), `today` é um relógio injetável. O contrato
   fixa o "hoje" em 2026-12-10 (status `overdue`, pagamento no dia, aporte futuro etc. dependem dele). Se algum
   cálculo de "hoje" ficar só no servidor (RPC com `current_date`), os testes que dependem dele vão divergir: passar
   o dia como parâmetro da RPC.
2. Trocar o `import` por variável em `loadCreateApiServices` pelo import estático (`TODO(api)` no runner).
3. Ligar o script `test:db` (ver "Pedidos ao orquestrador").
4. Para a conta nova: o runner apaga até as categorias padrão no `reset` e deixa o `import_app_data` recolocar as do
   seed. A RPC precisa aceitar categorias/tags com ids próprios numa conta sem categorias.
5. Erros: o contrato exige `ValidationError`/`ConflictError`/`NotFoundError` com as mensagens do mock onde o teste
   confere texto (ex.: `'O valor deve ser maior que zero.'`, a mensagem da importação).

**O que ficou só no mock** (`src/services/mock/armazenamento.test.ts`): persistência em `fng-data-v1`, JSON/versão
corrompidos, migração v1→v2, cota cheia (`PersistenceError`), versão mais nova, evento `storage` entre abas,
`resetMockData`/`configureMock` fora da API pública, e a asserção de "createMany grava numa única escrita"
(a versão de contrato só confere que todas entraram).

**Contagem de testes.** Antes: 513. Depois: 524 (`npm test`), mais 101 de contrato que o runner do Supabase pula sem
ambiente. Dos 109 testes dos três arquivos movidos: 96 viraram contrato, 13 ficaram no mock, +1 novo no mock
(escrita única do `createMany`). Novos: 5 de `importAppData`, 4 de erros, 1 do hook `useOnlineStatus`. Nenhuma
cobertura perdida.

## 2. `data.importAppData(data: AppData): Promise<void>`

- Interface `DataService` (`src/services/types.ts`) e mock (`createDataService` em `src/services/mock/simple.ts`).
- Valida com `appDataSchema` (`ValidationError`). Se a conta já tem contas, cartões ou lançamentos:
  `ConflictError('Sua conta já tem dados. A importação só funciona numa conta vazia.')`, a mesma mensagem e regra da
  RPC `import_app_data`. Senão grava tudo de uma vez (`writeState`).
- `shortcut:` o mock só valida o formato; não confere se os ids apontam para registros do lote (a RPC deve conferir
  com FK).
- Hook `useImportAppData()` em `src/services/queries/misc.ts`: invalida todo o cache no sucesso. A tela de
  "importar dados deste navegador" é do agente `sync`.
- Testes em `import.contract.ts`: importa o seed numa conta vazia e compara ids por coleção e a carteira; dado
  inválido (nada gravado); conta com dados (mensagem exata, nada muda); conta só com uma conta cadastrada; validação
  antes do conflito. Não há teste de "só um cartão" porque o cadastro de cartão ainda leva o campo `theme`, que o
  agente `regras` remove.

## 3. Sem conexão (§4)

- `useOnlineStatus()` (`src/components/ui/use-online-status.ts`, exportado em `@/components/ui`): `useSyncExternalStore`
  com os eventos `online`/`offline` e `navigator.onLine`.
- `OfflineBanner` (`src/app/layout/OfflineBanner.tsx`), montado em `RootLayout` logo abaixo da `Topbar`. A região
  `role="status"` fica sempre no DOM, só o conteúdo aparece (o leitor de tela anuncia). Só tokens de cor.
- **Ponto central dos botões:** `Button` (`src/components/ui/Button.tsx`) ganhou `needsConnection`. Padrão: ligado em
  `type="submit"`, então os 15 formulários de salvar (cartão, categoria, tag, dívida, meta, aporte, investimento,
  conta, ajuste, transferência, lançamento, pagar fatura, pagar lançamento, perfil, dados) ficam desabilitados
  offline sem editar nenhuma tela. Passei `needsConnection` explícito nos botões de excluir de
  `RemoveCardDialog` e `RemoveTransactionDialog`.
- **Fora da cobertura** (botões `onClick` que gravam e não são `submit`; o banner avisa, mas o clique ainda dispara e
  falharia com `PersistenceError`): marcar pago/pendente (`TransactionRow`/listas), arquivar/pausar/retomar/duplicar
  meta (`GoalsPage`, `goal-bits`), arquivar conta/categoria, reordenar categorias/metas, remover tag/investimento,
  ligar/desligar switches das Configurações. Bastaria `needsConnection` em cada um (ou `useOnlineStatus` onde não é
  `Button`).
- No mock isso é inofensivo: `navigator.onLine` só é falso sem rede de verdade.
- `PersistenceError` (`src/services/errors.ts`): mensagem agora é parâmetro (padrão continua a do armazenamento);
  `PersistenceError.offline()` devolve a de rede, "Sem conexão: a alteração não foi salva."; `isNetworkFailure(error)`
  reconhece `TypeError`/"Failed to fetch"/"Load failed", `AuthRetryableFetchError`, `status` 0 ou 5xx e navegador
  offline. O `api` usa assim: `if (isNetworkFailure(e)) throw PersistenceError.offline()`.

## Como testar

```
npm test                                   # inclui a suíte de contrato no mock
npx vitest run src/services/mock/contract.test.ts
npm run typecheck && npm run lint && npm run build
node scripts/with-env.mjs npx vitest run --config vitest.db.config.ts   # Supabase (depois do agente api)
```

Banner: no DevTools, aba Network, "Offline": o banner aparece e os botões "Salvar" ficam desabilitados.

## Pedidos ao orquestrador (fora do meu escopo)

- `package.json`: `"test:db": "node scripts/with-env.mjs npx vitest run --config vitest.db.config.ts"`.
- Editei `tsconfig.node.json` (só incluí `vitest.db.config.ts` na lista, para o typecheck e o ESLint enxergarem).
- Nenhuma dependência nova.

## Pendências

- O runner do Supabase não foi executado (sem `createApiServices`, sem RPC, sem ambiente nesta máquina).
  A parte de admin API (`createUser`/`deleteUser`/login) compila, mas não foi exercitada.
- `reset` por teste apaga e reimporta o seed inteiro (~1 mil linhas): serão ~100 reimportações. Se ficar lento,
  trocar por um snapshot restaurado por RPC de teste ou agrupar testes que só leem.
- Os testes de RLS (duas pessoas) são do agente `banco`; `createTestUsers` já devolve A e B para ele.
