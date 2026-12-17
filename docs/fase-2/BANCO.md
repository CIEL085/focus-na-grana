# Banco de dados da Fase 2: contrato para `src/services/api/`

Este documento é o **contrato** entre o banco (`supabase/migrations/`) e quem escreve `src/services/api/`.
Tudo aqui foi conferido por testes em PGlite (`npm run test:sql`). Escopo e decisões: `docs/PLANEJAMENTO-FASE-2.md` §2 e §3.

Resumo da divisão de trabalho:

- **CRUD simples de uma linha** (contas, cartões novos, categorias, tags, investimentos, configurações): REST
  direto (`supabase.from(...)`), protegido por RLS, `CHECK`, FK e alguns triggers.
- **Operação de várias linhas ou com regra de negócio**: RPC (`supabase.rpc(...)`), uma transação cada.
- **Cálculos** (faturas, saldos, projeção, ritmo de meta, status "atrasado"): continuam em `src/lib`, a partir de um
  retrato dos dados (`loadSnapshot`).

## 1. Convenções

| Assunto          | Regra                                                                                                                                                                                                                                                                  |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Nomes            | Tabelas e colunas em `snake_case`; as entidades TS são `camelCase`. O mapeamento está na §2.                                                                                                                                                                           |
| Dinheiro         | `bigint` em centavos. O PostgREST devolve número JSON (seguro até 2^53). Parâmetros de RPC também em centavos.                                                                                                                                                         |
| Datas            | Coluna `date` ⇄ string `YYYY-MM-DD`. Mês de fatura: `text` `YYYY-MM`.                                                                                                                                                                                                  |
| Ids              | `uuid`. O front pode mandar o próprio `id` no insert REST. Nas RPCs o banco gera.                                                                                                                                                                                      |
| `user_id`        | Todas as tabelas da pessoa têm `user_id` com padrão `auth.uid()`: **não envie** `user_id` nos inserts.                                                                                                                                                                 |
| `updated_at`     | Atualizado por trigger. Não envie.                                                                                                                                                                                                                                     |
| Status `overdue` | **Nunca é gravado.** Só existe `paid` e `pending`. O serviço calcula `overdue` na leitura (pendente com data passada; no crédito, fatura vencida e não paga), como o mock faz em `viewTransaction`.                                                                    |
| "Hoje"           | No banco é a data no fuso `profiles.timezone` (`private.user_today()`). Use o mesmo critério no front.                                                                                                                                                                 |
| Funções internas | Ficam no schema `private` (fora da API). Só as de `public` são o contrato.                                                                                                                                                                                             |
| Nome dos params  | Toda RPC usa parâmetros com prefixo `p_` (`supabase.rpc('pay_invoice', { p_card_id, ... })`). Chaves dos `jsonb` de entrada e de saída são **snake_case** (as mesmas colunas).                                                                                         |
| Paginação        | O Supabase corta cada consulta em **1.000 linhas** (`api.max_rows`). `transactions` (e, com o tempo, `goal_contributions`, `transaction_tags`) precisam paginar com `.range(a, b)` com ordenação estável (`date desc, id desc`) até vir menos que o tamanho da página. |

## 2. Tabelas e mapeamento das entidades

`—` = não existe no banco. Colunas comuns omitidas: `user_id`, `created_at`, `updated_at`.

### `profiles` (← `Settings`, 1 linha por pessoa, `id = auth.uid()`)

Criada por trigger no cadastro. Sem `insert`/`delete` pelo app: leia e atualize a própria linha.

| Entidade (`Settings`) | Coluna            | Notas                                               |
| --------------------- | ----------------- | --------------------------------------------------- |
| `theme`               | `theme`           | `dark \| light \| system` (padrão `system`)         |
| `monthStartDay`       | `month_start_day` | 1 a 28 (padrão 1)                                   |
| `reducedMotion`       | `reduced_motion`  | boolean (padrão false)                              |
| `mascotEnabled`       | `mascot_enabled`  | boolean (padrão true)                               |
| `tipsFrequency`       | `tips_frequency`  | `low \| normal \| high` (padrão `normal`)           |
| `displayName`         | `display_name`    | até 40 caracteres; padrão: nome do cadastro/e-mail  |
| — (novo)              | `timezone`        | padrão `America/Sao_Paulo`; fuso inválido = `P0V01` |

### `accounts` (← `Account`)

`id`, `name`, `type`, `institution` (padrão `''`), `initial_balance` (← `initialBalance`, padrão 0, pode ser negativo),
`color`, `icon`, `include_in_wallet` (← `includeInWallet`, padrão true), `archived` (padrão false).
`archive`/`unarchive` = `update ... set archived`.

### `cards` (← `Card`) e `card_rules` (← `Card.rules`)

| Entidade (`Card`)                                     | Coluna                                                                                                              |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `id`, `nickname`, `bank`, `brand`, `last4`, `texture` | mesmos nomes                                                                                                        |
| `limit`                                               | `credit_limit` (`limit` é palavra reservada)                                                                        |
| `closingDay`, `dueDay`                                | `closing_day`, `due_day` (sempre a regra mais recente)                                                              |
| `theme`                                               | **não existe** (decisão 2: só a textura)                                                                            |
| `rules?: CardRule[]`                                  | linhas de `card_rules` do cartão: `from_invoice_month`, `closing_day`, `due_day`. **Sem linhas = `rules` ausente.** |

`last4` tem `CHECK ~ '^[0-9]{4}$'`; não há coluna para número completo, CVV ou validade.
Criar cartão: `insert` REST (sem `card_rules`). **Editar cartão: sempre `update_card`** (ele cuida da regra nova).
`cards.get/list`: `select('*, card_rules(from_invoice_month, closing_day, due_day)')`.

### `categories` (← `Category`) e `tags` (← `Tag`)

`categories`: `id`, `name`, `color`, `icon`, `kind`, `description` (padrão `''`), `order` → **`position`**
(sem valor, um trigger põe na última posição), `archived`.
`tags`: `id`, `name`, `color`, `categoryId` → `category_id` (null = tag livre; `unlinkCategory` = `update set category_id = null`).
Nome da tag é único por pessoa sem diferenciar maiúsculas.

### `transactions` (← `Transaction`) e `transaction_tags` (← `Transaction.tagIds`)

| Entidade                                | Coluna(s)                                                                                          |
| --------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `kind`, `amount`, `date`, `description` | mesmos nomes (`amount` sempre > 0)                                                                 |
| `categoryId`, `accountId`, `cardId`     | `category_id`, `account_id`, `card_id`                                                             |
| `paymentMethod`                         | `payment_method`                                                                                   |
| `installment?: { n, total }`            | `installment_n`, `installment_total` (ambos nulos ou ambos preenchidos)                            |
| `recurrence?: { frequency, endDate }`   | `recurrence_frequency` (`monthly \| yearly`), `recurrence_end_date`                                |
| `status`                                | `status` (`paid \| pending`; `overdue` é calculado, ver §1)                                        |
| `purchaseId`, `debtId`, `invoiceMonth`  | `purchase_id`, `debt_id`, `invoice_month`                                                          |
| `tagIds`                                | linhas de `transaction_tags` (`transaction_id`, `tag_id`): `select('*, transaction_tags(tag_id)')` |

Restrições: `CHECK` de crédito (`payment_method = 'credit'` ⇒ `card_id` e `invoice_month` preenchidos, `account_id` nulo,
`kind <> 'income'`; fora do crédito ⇒ sem cartão nem fatura), pago fora do crédito exige `account_id`.
**Recorrência:** cada ocorrência é uma linha. O front expande a repetição em até 12 ocorrências (`expandRecurrence` em
`src/features/transactions/transaction-form.ts`) e manda todas em `create_transactions`, cada uma com `recurrence_frequency`
(e `recurrence_end_date`, se houver); o banco não expande recorrência sozinho. Só a compra sem parcelamento guarda
recorrência (parcelado ignora).

**Leituras e filtros** (`transactions.list`): filtre por `date`, `category_id`, `card_id`, `account_id`, `kind`,
`payment_method`, `purchase_id`, `debt_id`, `amount` direto no PostgREST. O filtro de `status` efetivo (`overdue`),
`tagIds` e a busca por texto sem acento são mais fáceis de fazer no cliente depois do `select` (ou em `loadSnapshot`).

### `debts` (← `Debt`)

`id`, `name`, `type`, `total_amount`, `installment_amount`, `installments_total`, `installments_paid`,
`interest_rate` (`numeric`, % ao mês, nulo = ausente), `due_day`, `category_id` (cada um ← o camelCase correspondente).
**`installments_paid` é mantido por trigger** a partir dos lançamentos da dívida (`debt_id`): +1 quando uma parcela vira
paga, −1 quando volta a pendente ou é apagada. Não escreva esse campo à mão (só pelo `update_debt`).

### `investments` (← `Investment`)

`id`, `name`, `type`, `institution`, `invested_amount`, `current_amount`, `date`, `maturity` (nulo apaga o vencimento),
`liquidity`, `goal` (texto livre). `CHECK (maturity >= date)`.

### `goals` (← `Goal`), `goal_investments` (← `Goal.linkedInvestmentIds`), `goal_contributions` (← `GoalContribution`)

| Entidade (`Goal`)                                           | Coluna                                                                  |
| ----------------------------------------------------------- | ----------------------------------------------------------------------- |
| `targetAmount`, `initialAmount`                             | `target_amount`, `initial_amount`                                       |
| `createdAt` (**data**)                                      | **`start_date`** (`created_at` é o carimbo de gravação, não usar)       |
| `deadline`, `kind`, `icon`, `color`, `cover`, `description` | mesmos nomes                                                            |
| `fundingMode`                                               | `funding_mode` (`manual \| monthly \| linkedInvestments \| linkedDebt`) |
| `monthlyContribution`                                       | `monthly_contribution`                                                  |
| `linkedInvestmentIds`                                       | linhas de `goal_investments` (`goal_id`, `investment_id`)               |
| `linkedDebtId`                                              | `linked_debt_id`                                                        |
| `milestones`                                                | `milestones` (`int[]`, padrão `{25,50,75,100}`)                         |
| `priority`, `status`                                        | `priority` (única entre as não arquivadas), `status`                    |

`status` gravado pode estar "velho" (ex.: `active` com meta já batida por causa de um investimento vinculado). O status
que o app mostra é o **efetivo**: ativa/concluída seguem o progresso, pausada/arquivada não mudam sozinhas. As RPCs de
meta devolvem `effective_status` pronto; na leitura (`list`) calcule com `src/lib/goals.ts`, como o mock.
`goal_contributions`: `id`, `goal_id`, `amount`, `date`, `note` (`goalId` → `goal_id`).

### `transfers`, `balance_adjustments`, `invoice_payments`

- `transfers` (← `Transfer`): `from_account_id`, `to_account_id`, `amount`, `date`, `note`; `CHECK (from <> to)`.
- `balance_adjustments` (← `BalanceAdjustment`): `account_id`, `amount` (**com sinal**, `<> 0`), `date`, `note`.
- `invoice_payments` (← `InvoicePayment`): `card_id`, `account_id`, `invoice_month`, `amount`, `date`;
  `unique (card_id, invoice_month)`.

### `tips` (← `Tip`, **global**, só leitura)

`id`, `title`, `body`, `tags` (`text[]`), `trigger_status` (← `triggerStatus`). 24 dicas carregadas por migration, com os
mesmos ids do mock. Só `select` para quem está logado.

## 3. RPCs

Todas `security invoker` (a RLS de quem chama vale), `set search_path = ''`, `execute` só para `authenticated`
(e `service_role`); visitante sem login não chama nenhuma. **Exceção justificada:** `delete_account()` é
`security definer` (precisa apagar em `auth.users`); a primeira linha confere `auth.uid()`.

Retornos `jsonb` usam as chaves snake_case das colunas. **Lançamento** = linha de `transactions` + `tag_ids` (array de
uuid). **Meta** = linha de `goals` + `linked_investment_ids` + `effective_status`. **Cartão** = linha de `cards` + `rules`
(array de `{ from_invoice_month, closing_day, due_day }` ou `null`).

Parâmetros `jsonb` de entrada (itens de lançamento, patches, metas, dívidas): só as chaves snake_case listadas.
Em patches, chave ausente ou `null` = não mexe (exceção: `account_id`, onde `null` tira a conta, e `cover`).

| RPC                                           | Assinatura                                                                                                                                                                                                                                     | Retorno                                                                    | Método de `Services`                             |
| --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- | ------------------------------------------------ |
| `create_transactions`                         | `(p_items jsonb)`: array de itens com `kind, amount, date, description, category_id, payment_method`, e opcionais `account_id, card_id, tag_ids[], installments, recurrence_frequency, recurrence_end_date, status, debt_id`                   | array de lançamentos criados (uma linha por parcela)                       | `transactions.create`, `transactions.createMany` |
| `update_transaction`                          | `(p_id uuid, p_patch jsonb)`: `kind, amount, date, description, category_id, tag_ids, payment_method, account_id, card_id, recurrence_frequency, recurrence_end_date, status, debt_id`                                                         | lançamento                                                                 | `transactions.update`                            |
| `remove_transaction`                          | `(p_id uuid, p_whole_purchase boolean default false)`                                                                                                                                                                                          | `void`                                                                     | `transactions.remove`                            |
| `mark_transaction_paid`                       | `(p_id uuid, p_account_id uuid default null)`                                                                                                                                                                                                  | lançamento                                                                 | `transactions.markPaid`                          |
| `mark_transaction_pending`                    | `(p_id uuid)`                                                                                                                                                                                                                                  | lançamento                                                                 | `transactions.markPending`                       |
| `update_card`                                 | `(p_id uuid, p_patch jsonb)`: `nickname, bank, brand, last4, credit_limit, closing_day, due_day, texture`                                                                                                                                      | cartão (com `rules`)                                                       | `cards.update`                                   |
| `pay_invoice`                                 | `(p_card_id uuid, p_invoice_month text, p_account_id uuid, p_date date default null, p_expected_amount bigint default null)`                                                                                                                   | linha de `invoice_payments`                                                | `cards.payInvoice`                               |
| `transfer_between_accounts`                   | `(p_from_account_id uuid, p_to_account_id uuid, p_amount bigint, p_date date default null, p_note text default null)`                                                                                                                          | linha de `transfers`                                                       | `accounts.transfer`                              |
| `adjust_account_balance`                      | `(p_account_id uuid, p_actual_balance bigint, p_date date default null, p_note text default null)`                                                                                                                                             | linha de `balance_adjustments`                                             | `accounts.adjustBalance`                         |
| `create_debt`                                 | `(p_debt jsonb)`: `name, type, installment_amount, installments_total, due_day, category_id` + opcionais `total_amount, installments_paid, interest_rate`                                                                                      | linha de `debts`                                                           | `debts.create`                                   |
| `update_debt`                                 | `(p_id uuid, p_patch jsonb)`: mesmas chaves (`interest_rate: null` apaga)                                                                                                                                                                      | linha de `debts`                                                           | `debts.update`                                   |
| `remove_debt`                                 | `(p_id uuid)`                                                                                                                                                                                                                                  | `void`                                                                     | `debts.remove`                                   |
| `pay_debt_installment`                        | `(p_debt_id uuid, p_account_id uuid)`                                                                                                                                                                                                          | `{ debt, transaction }`                                                    | `debts.payInstallment`                           |
| `create_goal`                                 | `(p_goal jsonb)`: `name, target_amount, deadline, kind, icon, color, funding_mode` + opcionais `initial_amount, start_date, cover, description, monthly_contribution, linked_investment_ids[], linked_debt_id, milestones[], priority, status` | meta                                                                       | `goals.create`                                   |
| `update_goal`                                 | `(p_id uuid, p_patch jsonb)`: mesmas chaves (`cover: null` apaga a capa)                                                                                                                                                                       | meta                                                                       | `goals.update`                                   |
| `add_goal_contribution`                       | `(p_goal_id uuid, p_amount bigint, p_date date default null, p_note text default null)`                                                                                                                                                        | `{ contribution, goal, before_current, after_current, target, completed }` | `goals.addContribution`                          |
| `pause_goal` / `archive_goal` / `resume_goal` | `(p_id uuid)`                                                                                                                                                                                                                                  | meta                                                                       | `goals.pause` / `archive` / `resume`             |
| `reorder_goals`                               | `(p_ids uuid[])`                                                                                                                                                                                                                               | array de metas na nova ordem                                               | `goals.reorder`                                  |
| `duplicate_goal`                              | `(p_id uuid)`                                                                                                                                                                                                                                  | meta                                                                       | `goals.duplicate`                                |
| `reorder_categories`                          | `(p_ids uuid[])`                                                                                                                                                                                                                               | array de linhas de `categories` na nova ordem                              | `categories.reorder`                             |
| `import_app_data`                             | `(p_payload jsonb)`: um `AppData` da Fase 1 **como está** (camelCase)                                                                                                                                                                          | contagem por tabela                                                        | `data.importAppData` (outro agente)              |
| `delete_account`                              | `()`                                                                                                                                                                                                                                           | `void`                                                                     | "Excluir minha conta"                            |

Notas por RPC:

- **`create_transactions`**: valida todos os itens e grava numa transação (se um falhar, nenhum entra). Parcelado:
  `installments` > 1 só no crédito; centavos que sobram vão na 1ª parcela; todas ganham o mesmo `purchase_id`;
  `invoice_month` da parcela _n_ = fatura base + (_n_ − 1) meses, pela regra do cartão vigente no mês da compra
  (`src/lib/invoices.ts`: compra com dia **anterior** ao fechamento cai na fatura do próprio mês). Status padrão: crédito
  `pending`; senão `paid` se a data é ≤ hoje e há conta; `overdue` vira `pending`. Compra em fatura já paga: conflito.
- **`update_transaction`**: descrição, categoria e tags valem para a compra inteira (menos parcelas de fatura paga);
  data e cartão também (recalculando `invoice_month`). Recusa: trocar crédito ⇄ outras formas, mudar `status` de crédito,
  mexer em compra de fatura paga.
- **`update_card`**: mudar fechamento/vencimento grava a regra em `card_rules` (a partir da fatura aberta, se o novo
  fechamento ainda não passou; senão da próxima) e reclassifica o `invoice_month` dos créditos **não pagos** daquela
  fatura em diante. Faturas pagas e anteriores não mudam.
- **`pay_invoice`**: trava o cartão (`for update`), confere que fechou, que tem total, que `p_expected_amount` (se vier)
  bate e a data; marca as compras como pagas e grava o pagamento. A fatura é identificada por `(card_id, invoice_month)`.
- **`create_debt`**: gera as parcelas restantes como lançamentos pendentes `fixed`/`debit` a partir do próximo
  vencimento; dívida `recurring` gera 12 meses. **`update_debt`** acerta as pendentes (valor, categoria, nome, dia) e deixa
  exatamente `total − pagas`. **`remove_debt`** apaga as pendentes e tira o vínculo das pagas.
- **`create_goal`/`update_goal`**: meta vinculada nasce com o progresso do vínculo em `initial_amount`. `linkedDebt`
  recalcula o alvo a partir da dívida. `linked_investment_ids` troca o conjunto inteiro.
- **`add_goal_contribution`**: `completed = before_current < target and after_current >= target` (e a meta vira `done`).
  O serviço calcula `newMilestones` com `newlyReachedMilestones(milestones, before_current, after_current, target)` e o
  `GoalProgress` com `src/lib/goals.ts`.
- **`import_app_data`**: só numa conta **vazia** (sem contas, cartões, lançamentos, dívidas, investimentos, metas nem
  transferências). As categorias/tags do JSON **substituem** as padrão. Todos os ids são regerados (o seed do mock usa ids
  fixos e `id` é chave primária global); as referências são remapeadas. `tips` e `card.theme` do JSON são ignorados.
  Valide o JSON no front com `appDataSchema` antes de chamar.
- **`delete_account`**: apaga a conta de quem chama e tudo dela (cascata). Depois disso a sessão é inválida: faça
  `signOut()` localmente.

## 4. Erros: do banco para `ServiceError`

As RPCs levantam exceções com `errcode` próprio. O PostgREST devolve `{ code, message, hint, details }`.

| Código     | Origem                                 | Vira                                                           | Detalhe                                                                                                                                                                |
| ---------- | -------------------------------------- | -------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `P0V01`    | RPC (validação)                        | `ValidationError([{ path: hint, message }])`                   | `hint` = campo **camelCase da entidade TS** (`amount`, `categoryId`, `cardId`, `expectedAmount`, `recurrence.endDate`...); `message` já está em pt-BR, igual à do mock |
| `P0C01`    | RPC ou trigger (conflito com o estado) | `ConflictError(message)`                                       | também vem dos triggers (fatura paga, categoria com lançamentos, investimento que sustenta uma meta, dívida quitada)                                                   |
| `P0N01`    | RPC (não encontrado)                   | `NotFoundError(hint)`                                          | `hint` = nome da entidade (`Lançamento`, `Cartão`, `Conta`, `Meta`...); `message` já é "`<entidade> não encontrado(a).`"                                               |
| `PGRST116` | REST `.single()` sem linha             | `NotFoundError(<entidade do serviço>)`                         |                                                                                                                                                                        |
| `23505`    | único                                  | depende da restrição (abaixo)                                  | `error.details`/mensagem traz o nome da restrição                                                                                                                      |
| `23503`    | FK                                     | depende da restrição (abaixo)                                  |                                                                                                                                                                        |
| `23514`    | CHECK                                  | `ValidationError` genérico ("Dados inválidos.")                | só acontece se o front deixou passar algo que o Zod pegaria                                                                                                            |
| `42501`    | RLS / privilégio                       | `PersistenceError` ou erro genérico                            | linha de outra pessoa nunca aparece: um `update`/`delete` de id alheio afeta 0 linhas                                                                                  |
| rede / 5xx |                                        | `PersistenceError` ("Sem conexão: a alteração não foi salva.") |                                                                                                                                                                        |

Restrições únicas e de FK que o serviço precisa traduzir (o nome vem na mensagem do Postgres):

| Restrição                                                                                     | Quando                                                                                   | Vira                                                                                        |
| --------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `tags_user_id_lower_name_key` (23505)                                                         | criar/renomear tag com nome repetido                                                     | `ValidationError({ path: 'name', message: 'Já existe uma tag com esse nome.' })`            |
| `invoice_payments_card_id_invoice_month_key` (23505)                                          | pagar a mesma fatura duas vezes (só por insert direto; `pay_invoice` já devolve `P0C01`) | `ConflictError('Esta fatura já foi paga.')`                                                 |
| `goals_user_id_priority_key` (23505)                                                          | prioridade repetida entre metas não arquivadas                                           | `ValidationError({ path: 'priority', message: 'Já existe uma meta com essa prioridade.' })` |
| `transactions_card_fk`, `invoice_payments_card_fk` (23503)                                    | `delete` de cartão com lançamentos/pagamentos                                            | `ConflictError('Este cartão tem lançamentos e não pode ser removido.')`                     |
| `tags_category_fk`, `transactions_category_fk`, `debts_category_fk` (23503)                   | `insert`/`update` apontando para categoria inexistente                                   | `ValidationError({ path: 'categoryId', message: 'Categoria não encontrada.' })`             |
| `transactions_account_fk`, `transfers_*_account_fk`, `balance_adjustments_account_fk` (23503) | conta inexistente                                                                        | `ValidationError({ path: 'accountId', message: 'Conta não encontrada.' })`                  |
| `transactions_card_fk` (23503, em insert)                                                     | cartão inexistente                                                                       | `ValidationError({ path: 'cardId', message: 'Cartão não encontrado.' })`                    |

Regras que também valem para quem grava direto pelo REST (triggers, mensagens iguais às do mock):

- categoria com lançamentos/dívidas não muda de `kind` (`P0C01`: "Esta categoria já tem lançamentos; crie outra do tipo desejado.");
- investimento que é o único vínculo de uma meta ativa não é apagado (`P0C01`: "A meta \"X\" depende só deste investimento...");
- compra de crédito em fatura paga não é alterada nem apagada (`P0C01`);
- marcar como paga parcela de dívida já quitada (`P0C01`: "Esta dívida já está quitada.");
- fuso horário inválido em `profiles.timezone` (`P0V01`).

## 5. Realtime

Estas tabelas estão na publicação `supabase_realtime`: `profiles`, `accounts`, `cards`, `card_rules`, `categories`, `tags`,
`debts`, `transactions`, `transaction_tags`, `investments`, `goals`, `goal_investments`, `goal_contributions`, `transfers`,
`balance_adjustments`, `invoice_payments`. `replica identity` padrão: o evento de `delete` traz só a chave primária, o que
basta para invalidar o cache. A RLS vale no Realtime (cada pessoa só recebe o que é dela). `tips` não está na publicação.

## 6. Cadastro e catálogos

Ao criar a conta (`insert` em `auth.users`), o trigger `on_auth_user_created` cria o `profiles` (com o padrão acima; o
`display_name` vem de `raw_user_meta_data.display_name` ou da parte do e-mail antes do `@`) e copia as **14 categorias**
e as **12 tags** padrão. A conta começa sem contas, cartões nem lançamentos.

## 7. Para quem escreve outras migrations e testes

- Migrations do banco-base: faixa `202612171...`. Automações: `202612172...`. Quem criar função em `public` precisa
  repetir o padrão: `security invoker`, `set search_path = ''`, `revoke all ... from public, anon` e
  `grant execute ... to authenticated` (o laço de `20261217101000_realtime_and_grants.sql` só cobre o que existia
  quando ele rodou). Funções de apoio vão em `private`. Para `updated_at`, use `public.set_updated_at()`.
- Testes de SQL: `supabase/tests/pglite.ts` (API documentada no cabeçalho do arquivo): `createTestDb()`,
  `createUser()`, `asUser(db, userId, fn)`, `asAnon`, `asService`, `sqlError`. `supabase/tests/fixtures.ts` monta pessoas
  de teste (`createPerson`). Rodar: `npm run test:sql` (o `npm test` normal não roda esses testes).
- Aplicar no projeto remoto: só o orquestrador (`npm run db:push`).
