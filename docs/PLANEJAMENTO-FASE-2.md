# Planejamento da Fase 2 — Supabase + N8N

Continua o `docs/PLANEJAMENTO.md` (§11) e o `docs/RELATORIO-FASE-1.md`. Valem os mesmos contratos de
`docs/CONTRATOS.md` (centavos, datas ISO, só `last4`, repo público). Se algo aqui conflitar com o planejamento
original, o original vence até ser atualizado.

**Objetivo:** cada pessoa entra com a própria conta e os dados dela ficam no Supabase, protegidos por RLS.
As telas não mudam: só troca a implementação de `src/services`. Depois, o N8N entra com automações que rodam
fora do navegador (alertas, dicas por IA, importação de extrato, rentabilidade).

---

## 1. Decisões para tomar antes de começar

Recomendação primeiro. As marcadas com ★ mudam o schema e precisam de resposta antes da Etapa 1.

| #   | Decisão                                        | Recomendação                                                                                                                                                   |
| --- | ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1 ★ | Onde fica a lógica (a "decidir" da §11)        | **Decidido (17/12/2026):** como na §2. CRUD e leituras direto no Supabase, operações de várias linhas em funções do Postgres, cálculos continuam em `src/lib`. |
| 2 ★ | Tema × textura do cartão (pendência da Fase 1) | **Decidido (17/12/2026):** só a textura. O campo `theme` sai do cartão (tipos, schema Zod, cadastro e mock) e não vai para o banco.                            |
| 3   | Login                                          | E-mail + senha e link mágico já na Etapa 2. Google numa etapa seguinte (precisa criar o app OAuth no Google Cloud, passo seu).                                 |
| 4   | Modo demonstração                              | Manter o mock atrás de `VITE_DATA_SOURCE=mock` (padrão quando não há `VITE_SUPABASE_URL`). Quem clona o repo público roda sem conta.                           |
| 5   | Conta nova                                     | Começa vazia, só com categorias, tags e configurações padrão. Oferecer "importar meus dados deste navegador" (JSON da Fase 1).                                 |
| 6   | Ambientes                                      | Supabase local (CLI + Docker) para desenvolver e testar, mais um projeto remoto. Projeto separado de produção só quando houver usuários além de você.          |
| 7   | Onde publicar o front                          | Vercel (já conectado aqui). Hostinger também serve: é só um site estático.                                                                                     |
| 8   | Pendências de negócio da Fase 1                | Patrimônio descontando fatura aberta? "Fatura atual" = a que fecha ou a próxima a vencer? Recorrência com 12 ocorrências serve?                                |
| 9   | Fuso horário                                   | `America/Sao_Paulo` fixo nas Configurações (campo novo `timezone`). "Hoje" e "atrasado" seguem esse fuso no front e no banco.                                  |

---

## 2. Arquitetura

```
Navegador (React)
 ├─ src/lib            cálculos puros (faturas, saldos, projeção, metas, score) — iguais aos da Fase 1
 └─ src/services/api   implementação Supabase da interface `Services`
       ├─ leituras e CRUD simples ──► Supabase REST (supabase-js) ──► Postgres com RLS
       ├─ operações de várias linhas ──► funções do Postgres (RPC), uma transação cada
       └─ Realtime ──► invalida o cache do TanStack Query (substitui o evento `storage`)

N8N (servidor, fora do caminho crítico)
 ├─ cron / gatilho do banco ──► lê e grava com credencial própria (nunca no navegador)
 └─ alertas, dicas por IA, importação de extrato, rentabilidade
```

**Por quê:**

- **Os cálculos ficam em `src/lib`.** Fatura, saldo, projeção, ritmo de meta e score já têm testes e revisões.
  Reescrever em SQL ou no N8N duplica regra e abre divergência. O volume de uma pessoa (alguns milhares de
  lançamentos) cabe no navegador. A projeção **não** migra para o N8N (a §4.6 sugeria): o simulador precisa
  responder na hora.
- **O app funciona sem o N8N.** Se o N8N cair, só as automações param. Nenhuma tela depende dele.
- **Operação de várias linhas é atômica.** Hoje o mock grava tudo de uma vez no `localStorage`. No banco,
  "compra parcelada em 10x" são 10 linhas: ou entram todas ou nenhuma. Por isso essas operações viram funções
  do Postgres.
- **O navegador nunca fala com o N8N.** O app grava uma linha (ex.: "importação pedida") e o N8N reage por
  gatilho do banco. Não há URL de webhook no front nem no repo.

### 2.1 Mapa das operações

| Operação (`src/services/types.ts`)                                                                     | Como fica                                                             |
| ------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------- |
| `list`, `get`, `create`/`update` de uma linha (contas, categorias, tags, investimentos, configurações) | REST direto, protegido por RLS e `CHECK`                              |
| `transactions.create` (parcelado), `createMany`, `remove({ wholePurchase })`                           | RPC `create_transactions`, `remove_transaction`                       |
| `cards.update` (muda fechamento → nova regra + reclassifica faturas abertas)                           | RPC `update_card`                                                     |
| `cards.remove` (só sem lançamentos)                                                                    | FK `on delete restrict` + mensagem traduzida                          |
| `cards.payInvoice`                                                                                     | RPC `pay_invoice` (trava a fatura, confere total)                     |
| `accounts.transfer`, `adjustBalance`                                                                   | RPC (validação de data e conta arquivada)                             |
| `debts.create` (gera parcelas), `update`, `remove`, `payInstallment`                                   | RPCs                                                                  |
| `goals.addContribution`, `reorder`, `duplicate`, `pause`/`resume`/`archive`                            | RPCs                                                                  |
| `categories.reorder`, `tags.remove`, `tags.unlinkCategory`                                             | RPC / REST (FK com `cascade` tira a tag dos lançamentos)              |
| `reports.*`, `cards.listWithUsage`, `getInvoice`, `listInvoices`, `goals.listWithProgress`             | Carrega um retrato dos dados (`loadSnapshot`) e calcula com `src/lib` |
| `data.exportAll`                                                                                       | `loadSnapshot` (o mesmo formato `AppData`)                            |

`loadSnapshot` busca todas as tabelas da pessoa em paralelo e devolve um `AppData`. Atenção: o Supabase limita
cada consulta a 1.000 linhas por padrão; a implementação precisa paginar os lançamentos (ou subir `max_rows`).

A regra de validação continua dupla: os schemas Zod de `src/types/schemas.ts` validam no navegador (mensagens
em pt-BR por campo), e o banco garante o essencial com `CHECK`, FK e as RPCs (ninguém burla chamando a API
na mão).

---

## 3. Banco de dados

Migrations versionadas em `supabase/migrations/`. Nada de credencial ou dado real no repo. Os catálogos padrão
(categorias, tags, dicas) entram por **migration**, não pelo `seed.sql`: o Supabase só roda o `seed.sql` no banco
local, e o projeto remoto também precisa deles. O `seed.sql` fica para dados fictícios de desenvolvimento
(duas contas de teste com o histórico do gerador de mocks).

### 3.1 Convenções

- Tabelas e colunas em `snake_case`. A implementação `api` converte para o `camelCase` dos tipos.
- `id uuid primary key default gen_random_uuid()`. O front pode mandar o próprio id (o mock já usa
  `crypto.randomUUID()`).
- Toda tabela da pessoa tem `user_id uuid not null default auth.uid() references auth.users on delete cascade`,
  `created_at` e `updated_at` (trigger).
- **Dinheiro:** `bigint` em centavos, com `CHECK (amount > 0)` ou `>= 0` conforme o schema Zod.
- **Datas:** `date`. **Mês `YYYY-MM`:** `text` com `CHECK (x ~ '^\d{4}-(0[1-9]|1[0-2])$')`.
- **Enums:** `text` com `CHECK (x in (...))`. São mais fáceis de evoluir que `create type`.
- **Referências entre tabelas da mesma pessoa usam FK composta** `(user_id, x_id) → x(user_id, id)`. A RLS
  sozinha não impede gravar um lançamento apontando para a categoria de outra pessoa; a FK composta impede.

### 3.2 Tabelas

| Tabela                | Vem de                     | Observações                                                                                                                                                                                                                                       |
| --------------------- | -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `profiles`            | `Settings`                 | 1 linha por pessoa, `id = auth.uid()`. Criada por trigger no cadastro, com os padrões de hoje. Ganha `timezone`.                                                                                                                                  |
| `accounts`            | `Account`                  | `archived` em vez de excluir.                                                                                                                                                                                                                     |
| `cards`               | `Card`                     | `last4 CHECK (last4 ~ '^\d{4}$')`. Sem coluna para número completo, CVV ou validade.                                                                                                                                                              |
| `card_rules`          | `Card.rules`               | `(card_id, from_invoice_month)` único. `closing_day`/`due_day` do cartão = regra mais recente.                                                                                                                                                    |
| `categories`          | `Category`                 | `order` vira `position`. Trigger copia `DEFAULT_CATEGORIES` no cadastro.                                                                                                                                                                          |
| `tags`                | `Tag`                      | Nome único por pessoa (`unique (user_id, lower(name))`).                                                                                                                                                                                          |
| `transactions`        | `Transaction`              | `status in ('paid','pending')`: `overdue` é calculado na leitura, como no mock. `installment_n`/`installment_total`, `recurrence_frequency`/`recurrence_end_date` em colunas. `CHECK` de crédito ⇒ `card_id` e `invoice_month`, sem `account_id`. |
| `transaction_tags`    | `Transaction.tagIds`       | Tabela de ligação (FK de verdade; remover a tag remove o vínculo).                                                                                                                                                                                |
| `debts`               | `Debt`                     |                                                                                                                                                                                                                                                   |
| `investments`         | `Investment`               |                                                                                                                                                                                                                                                   |
| `goals`               | `Goal`                     | `milestones int[]`. `priority` única por pessoa entre metas não arquivadas (adiável no `reorder`).                                                                                                                                                |
| `goal_investments`    | `Goal.linkedInvestmentIds` | Tabela de ligação.                                                                                                                                                                                                                                |
| `goal_contributions`  | `GoalContribution`         |                                                                                                                                                                                                                                                   |
| `transfers`           | `Transfer`                 | `CHECK (from_account_id <> to_account_id)`.                                                                                                                                                                                                       |
| `balance_adjustments` | `BalanceAdjustment`        | `amount` com sinal, `<> 0`.                                                                                                                                                                                                                       |
| `invoice_payments`    | `InvoicePayment`           | `unique (card_id, invoice_month)`: impede pagar a mesma fatura duas vezes.                                                                                                                                                                        |
| `tips`                | `Tip`                      | **Global** (sem `user_id`), só leitura para quem está logado, carregada por migration.                                                                                                                                                            |

Tabelas das automações (Etapa 7):

| Tabela                        | Para quê                                                                                    |
| ----------------------------- | ------------------------------------------------------------------------------------------- |
| `notification_settings`       | Canais que a pessoa ligou (e-mail, Telegram, WhatsApp), antecedência e horário dos alertas. |
| `notifications`               | Histórico do que foi enviado (evita mandar o mesmo alerta duas vezes).                      |
| `fox_messages`                | Dicas personalizadas geradas por IA, lidas pelo Fox.                                        |
| `import_jobs` / `import_rows` | Extrato enviado, linhas lidas pelo N8N aguardando revisão da pessoa.                        |

### 3.3 RLS

- `enable row level security` em **todas** as tabelas, sem exceção.
- Política padrão das tabelas da pessoa: `using (user_id = (select auth.uid()))` e
  `with check (user_id = (select auth.uid()))` para `select/insert/update/delete`.
- `tips`: só `select` para `authenticated`.
- As RPCs são `security invoker` (respeitam a RLS de quem chama) e têm `set search_path = ''`. Se alguma
  precisar ser `security definer`, ela confere `auth.uid()` na primeira linha e isso é revisado.
- O front só usa a chave pública (`anon`/publishable). A chave `service_role` nunca vai para o navegador nem para
  o repo; só o N8N a tem, guardada nas credenciais dele.
- Índices em todas as colunas usadas pelas políticas e FKs (`user_id`, `(user_id, date)` em `transactions`,
  `(user_id, card_id, invoice_month)`).

### 3.4 Erros

A interface promete os mesmos erros da Fase 1 (`src/services/errors.ts`). A implementação `api` traduz:

| Do Supabase                                               | Vira                                                                              |
| --------------------------------------------------------- | --------------------------------------------------------------------------------- |
| RPC com `raise exception` código `P0V01` + `hint` = campo | `ValidationError([{ path: hint, message }])`                                      |
| RPC com código `P0C01`                                    | `ConflictError(message)`                                                          |
| `23505` (único)                                           | `ValidationError` ou `ConflictError` conforme a restrição                         |
| `23503` (FK)                                              | `ConflictError` ("tem lançamentos")                                               |
| nenhuma linha (`PGRST116`)                                | `NotFoundError`                                                                   |
| rede / 5xx                                                | `PersistenceError` (com nova mensagem: "Sem conexão: a alteração não foi salva.") |

As mensagens das RPCs são escritas em pt-BR, iguais às do mock, para os testes continuarem valendo.

---

## 4. Front-end

- `src/services/api/`: `client.ts` (cria o `supabase-js` com `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY`),
  `mappers.ts` (linha ↔ entidade), `errors.ts` (tabela acima), `snapshot.ts` e um arquivo por serviço, no
  mesmo desenho de `src/services/mock/`.
- `src/services/index.ts`: escolhe `createApiServices()` ou `createMockServices()` por `VITE_DATA_SOURCE`.
  `subscribeToExternalChanges` passa a vir da implementação escolhida (Realtime no Supabase).
- **Autenticação:** telas `/entrar`, `/cadastro`, `/esqueci-senha` e `/redefinir-senha`, com o Fox. Rotas
  do app protegidas; sessão expirada leva para `/entrar` e volta para onde estava. "Sair" e "Excluir minha
  conta" (com confirmação) nas Configurações. Nada disso existe no modo mock.
- **Importar dados do navegador:** se houver `localStorage["fng-data-v1"]` com dados que não são o seed, oferecer
  enviar para a conta (uma RPC `import_app_data` que grava tudo numa transação). Só com o "sim" da pessoa.
- **Sem conexão:** banner discreto e botões de salvar desabilitados; nada de fila offline nesta fase.
- **Dependência nova:** só `@supabase/supabase-js`. CLI do Supabase como `devDependency` (`supabase`).

---

## 5. Testes

1. **A suíte de serviços roda nas duas implementações.** Hoje `services.test.ts` e `regras.test.ts` (≈1.500
   linhas) testam o mock. Eles viram uma suíte de contrato que recebe a implementação por parâmetro e roda
   também contra o Supabase local. Esse é o principal critério de pronto: mesmo comportamento, mesmos erros.
2. **RLS:** testes com duas contas (A e B): B não lê, não altera, não apaga e não referencia nada de A, em
   todas as tabelas e RPCs.
3. **Restrições do banco:** inserir direto pela API (sem o front) não consegue gravar centavos negativos,
   crédito sem cartão, fatura paga duas vezes ou `last4` com mais de 4 dígitos.
4. `src/lib` continua com os testes de hoje. Os testes do Supabase rodam com `npm run test:db`, que exige o
   Supabase local ligado; `npm test` continua rodando sem Docker.
5. Antes de cada deploy: `get_advisors` do Supabase (segurança e performance) sem alerta.

---

## 6. Segurança (repo público)

- `.env.local` fora do Git (o `.gitignore` já cobre). No repo, só `.env.example` com valores vazios.
- A chave pública do Supabase pode ir para o front; a segurança vem da RLS. A `service_role` nunca.
- URLs de redirecionamento do login cadastradas no Supabase só para `localhost` e o domínio de produção.
- Confirmação de e-mail ligada; senha mínima de 8 caracteres; limite de tentativas padrão do Supabase.
- O N8N recebe o mínimo: para dica por IA, manda **totais por categoria**, nunca descrições de lançamentos.
- Revisão de segurança com a skill `security-audit` (já no projeto) no fim das Etapas 3 e 7.

---

## 7. Etapas

| Etapa                       | Entregas                                                                                                                                                                                        | Pronto quando                                                                                                  |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| **0. Decisões e setup**     | Respostas da §1. Projeto no Supabase (você cria a conta/projeto). `supabase init`, `supabase/` no repo, `@supabase/supabase-js`, `VITE_DATA_SOURCE`, scripts `db:start`, `db:reset`, `test:db`. | `npm run dev` segue igual no modo mock; Supabase local sobe.                                                   |
| **1. Schema + RLS**         | Migrations das tabelas da §3.2 (menos as de automação), RLS, índices, triggers (`updated_at`, perfil e catálogos no cadastro), migration das dicas, `seed.sql` de desenvolvimento.              | Testes de RLS com duas contas e de restrições verdes; advisors sem alerta.                                     |
| **2. Autenticação**         | Telas de login/cadastro/senha, rotas protegidas, sair, excluir conta.                                                                                                                           | Cadastro novo entra e vê o app vazio com as categorias padrão.                                                 |
| **3. Serviços Supabase**    | `src/services/api/` completo: REST, RPCs, mapeamento, erros, `loadSnapshot`. Suíte de contrato parametrizada.                                                                                   | Suíte de serviços verde no mock **e** no Supabase local. Typecheck, lint e build verdes. Revisão de segurança. |
| **4. Sincronia e migração** | Realtime invalidando o cache (duas abas, dois aparelhos), importação dos dados do navegador, exportar JSON, estados de "sem conexão".                                                           | Alterar no celular aparece no computador sem recarregar.                                                       |
| **5. Regras pendentes**     | `monthStartDay` aplicado em `src/lib` (resumo do mês, sobra, projeção, fluxo) e as respostas do item 8 da §1.                                                                                   | Testes novos em `src/lib` para mês financeiro começando no dia 5, 15 e 28.                                     |
| **6. Publicação**           | Deploy do front, variáveis de ambiente no provedor, URLs de login no Supabase, domínio.                                                                                                         | Você usa o app de verdade, no celular e no computador.                                                         |
| **7. N8N**                  | Uma automação por vez, nesta ordem: (a) alertas de vencimento, (b) dicas do Fox por IA, (c) importação de extrato CSV/OFX, (d) rentabilidade dos investimentos. PDF de fatura fica por último.  | Cada automação com teste ponta a ponta e desligável nas Configurações.                                         |

**Critério de pronto da Fase 2 (núcleo, Etapas 0–6):** login funcionando, dados no Supabase, RLS provada por
teste, a mesma suíte de serviços verde nas duas implementações, app publicado e o modo demonstração ainda
rodando sem Supabase.

### 7.1 Automações (Etapa 7) em detalhe

| Automação             | Gatilho                                                    | O que faz                                                                                                                                                                                    |
| --------------------- | ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Alertas de vencimento | Cron diário no horário da pessoa                           | Busca contas e faturas que vencem nos próximos N dias ou atrasaram, manda pelo canal escolhido e grava em `notifications`.                                                                   |
| Dicas do Fox por IA   | Cron semanal                                               | Manda totais do mês por categoria e o estado do Fox para um LLM, grava 3 a 5 dicas em `fox_messages`. O app mostra junto das dicas fixas.                                                    |
| Importação de extrato | Linha nova em `import_jobs` (Database Webhook com segredo) | Lê o arquivo do Storage, normaliza e grava em `import_rows`. A pessoa revisa, ajusta categoria e confirma no app; só então uma RPC cria os lançamentos. O N8N nunca grava lançamento direto. |
| Rentabilidade         | Cron diário em dia útil                                    | Atualiza `currentAmount` de CDB/Tesouro/LCI pelo CDI/Selic do Banco Central. Ações e cripto ficam para depois (precisam de API paga ou com limite).                                          |

O N8N acessa o banco com credencial própria guardada nele. Os workflows exportados vão para `n8n/` no repo
**sem credenciais** (o `.gitignore` já bloqueia `n8n/**/credentials*.json`).

---

## 8. Como executar

Mesmo modelo da Fase 1 (`docs/PROMPT-ORQUESTRADOR.md`): orquestrador no Opus, no máximo 2 subagentes Claude e
1 Codex ao mesmo tempo, cada um na sua worktree, PR por etapa, revisão independente antes do merge. Na Fase 2:

- Etapas 1 e 3 são sequenciais (o schema define as RPCs). Dentro da Etapa 3 dá para dividir por serviço
  (contas/cartões/lançamentos num agente, metas/dívidas/investimentos noutro) depois que `client.ts`,
  `mappers.ts` e `errors.ts` estiverem prontos.
- Etapa 2 (autenticação) pode rodar em paralelo à Etapa 1.
- Migration aplicada no projeto remoto só com seu "ok", depois de passar no Supabase local.
- Atualize `docs/CONTRATOS.md` (seção nova "Banco") e o README ("como rodar com Supabase") no fim da Etapa 3.

---

## 9. O que precisa de você

1. Responder as decisões da §1 (pelo menos as ★).
2. Criar o projeto no Supabase e colocar URL e chave pública no seu `.env.local` (eu não leio nem gravo chaves).
3. Docker instalado, para o Supabase local.
4. Na Etapa 2 com Google: criar o app OAuth no Google Cloud.
5. Na Etapa 6: conta no provedor do front e domínio, se quiser um.
6. Na Etapa 7: a instância do N8N (já tem uma?) e as contas dos canais de alerta (bot do Telegram, WhatsApp).
