# Agente `automacoes` (Fase 2, Etapa 7: banco + N8N)

Relatório do agente `automacoes` (Claude Sonnet 5.5). Branch `feat/fase-2-automacoes`. Escopo: o lado **banco** das
automações (tabelas, Storage, funções) e os **4 workflows do N8N**, mais o script que os publica. As telas
(Configurações, extrato, Fox) e a RPC que confirma o extrato são do agente `sync` (próxima leva).

## 1. A ideia em 30 segundos

```
App (navegador)                     Supabase                          N8N (servidor)
 ├─ liga/desliga as automações ───► notification_settings  ◄── lê ──── (service_role)
 ├─ envia o extrato ──► Storage `extratos/<user_id>/arquivo`
 │   e cria import_jobs 'pending' ─► import_jobs ◄── reserva, lê o arquivo, grava ─ import_rows
 ├─ revisa as linhas ─────────────► import_rows
 └─ lê alertas, dicas do Fox ◄───── notifications / fox_messages ◄── grava ───────
```

Três regras que explicam o desenho:

1. **O navegador nunca fala com o N8N.** O app só grava uma linha (`import_jobs`) e o N8N descobre por **polling**
   (a cada minuto). Não há URL de webhook no front nem no repo.
2. **O N8N nunca grava em `transactions`.** Ele só escreve em tabelas das automações. Quem transforma linhas do
   extrato em lançamentos é uma RPC do app, depois da revisão da pessoa.
3. **O N8N só chama funções `n8n_*`.** Elas são `security definer`, têm `execute` revogado para `anon` e
   `authenticated` e liberado só para `service_role`. A chave `service_role` fica só na credencial do N8N.

## 2. Arquivos

| Caminho                                                           | O que é                                                                                                              |
| ----------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `supabase/migrations/20261217200000_automacoes_tabelas.sql`       | 5 tabelas + RLS + índices + Realtime                                                                                 |
| `supabase/migrations/20261217200100_automacoes_storage.sql`       | bucket privado `extratos` e políticas de `storage.objects`                                                           |
| `supabase/migrations/20261217200200_automacoes_rentabilidade.sql` | colunas de indexador em `investments`                                                                                |
| `supabase/migrations/20261217200300_automacoes_funcoes_n8n.sql`   | 10 funções para o N8N (+ permissões)                                                                                 |
| `n8n/*.json`                                                      | os 4 workflows exportados (`active: false`, sem credenciais)                                                         |
| `n8n/lib/*.mjs` (+ `.d.mts`)                                      | a lógica pura (extrato CSV/OFX, fuso, rentabilidade, mensagens, validação das dicas). Fonte única, com testes        |
| `scripts/n8n-gerar.mjs` (+ `.d.mts`)                              | monta os JSON a partir das libs (cola uma cópia em cada nó Code)                                                     |
| `scripts/n8n-publicar.mjs`                                        | cria/atualiza os workflows na instância do N8N, sempre desativados                                                   |
| `src/n8n/*.test.ts`                                               | testes das libs, dos JSON e do código dos nós (rodam no `npm test`)                                                  |
| `supabase/tests/automacoes.test.ts`                               | testes de banco (RLS com duas contas, Storage, funções). Rodam no `npm run test:sql` **depois do merge com `banco`** |

### Como manter a cópia dos nós Code em sincronia

O nó Code do N8N é JavaScript solto dentro do JSON, sem `import`. Para a lógica ter teste e uma única fonte:

1. Edite **só** `n8n/lib/*.mjs` (e a estrutura dos workflows em `scripts/n8n-gerar.mjs`).
2. Rode `node scripts/n8n-gerar.mjs` e commite os JSON.
3. Esqueceu? `npm test` falha em `workflows.test.ts` ("estão em dia com `node scripts/n8n-gerar.mjs`") e há
   `node scripts/n8n-gerar.mjs --check`. O mesmo teste confere que cada nó Code contém a cópia exata da lib.

`src/n8n/code-nodes.test.ts` ainda **executa** o JavaScript de cada nó (com um `$` de mentira) para pegar erro de
ligação entre nós.

## 3. Banco

### 3.1 Tabelas (todas com RLS, `user_id default auth.uid()`, FK para `auth.users on delete cascade`)

| Tabela                  | Quem escreve                         | O que a pessoa pode fazer pelo app                                                                             |
| ----------------------- | ------------------------------------ | -------------------------------------------------------------------------------------------------------------- |
| `notification_settings` | a pessoa (uma linha por pessoa)      | ler, criar, alterar tudo da própria linha                                                                      |
| `notifications`         | só o N8N                             | só ler o próprio histórico                                                                                     |
| `fox_messages`          | só o N8N                             | ler, marcar `read_at`, apagar (título/corpo são da IA: update só em `read_at`)                                 |
| `import_jobs`           | a pessoa cria; o N8N avança o status | criar (só `pending`, só na própria pasta), pedir nova tentativa (`pending`) ou confirmar (`confirmed`), apagar |
| `import_rows`           | só o N8N                             | ler, ajustar `category_id`/`description`/`selected`, apagar linha                                              |

**`notification_settings`** (PK = `user_id`): `email_enabled` (padrão sim), `telegram_enabled` + `telegram_chat_id`
(ligar Telegram exige o chat id), `alerts_enabled` + `lead_days` (0 a 30, padrão 3) + `alert_hour` (0 a 23, hora
local, padrão 8), `ai_tips_enabled` (padrão **não**: manda totais a um LLM) e `yield_enabled` (padrão **não**:
altera `investments.current_amount`). Cada automação é desligável. Sem linha = tudo desligado. O e-mail de destino é
o do login; o fuso é `profiles.timezone`.

**`notifications`**: `unique (user_id, channel, dedupe_key)`. Os alertas de vencimento usam
`dedupe_key = 'due-digest:<data local>'` (um resumo por pessoa, dia e canal).

**`fox_messages`**: `week` (`2026-W51`) + `position` (1 a 5) únicos por pessoa; `mascot_state` sugerido; `read_at`;
`expires_at` (14 dias; o front deve ignorar as vencidas).

**`import_jobs`**: `kind` `csv|ofx`, `storage_path` (precisa começar com `<user_id>/`), `account_id` opcional
(FK composta com `accounts`), `status` `pending|processing|ready|error|confirmed`, `error_message`, `rows_count`,
`claimed_at`.

**`import_rows`**: `job_id` (FK composta com `import_jobs`, cascade), `position`, `date`, `description`, `amount`
em **centavos com sinal** (negativo = saída), `external_id` (FITID do OFX/identificador do CSV), `category_id`
sugerida (opcional, FK composta com `categories`), `selected` (padrão `true`).

### 3.2 Storage

Bucket privado `extratos`: limite de 5 MiB; tipos `text/csv`, `application/csv`, `text/plain`,
`application/vnd.ms-excel`, `application/x-ofx`, `application/ofx`, `application/vnd.intu.qfx` e
`application/octet-stream` (navegadores que não conhecem `.ofx`). Quem manda de verdade é a **política**:

- só mexe em `<auth.uid()>/<arquivo>` (um nível de pasta), e o nome tem de terminar em `.csv`, `.ofx` ou `.txt`
  (maiúsculas valem);
- cada pessoa lê, grava e apaga só os próprios arquivos; **não há política de update** (reenviar = outro arquivo);
- o N8N lê com `service_role`, que ignora a RLS.

O front **precisa mandar o `contentType`** no upload (ex.: `text/csv`, `application/x-ofx`).

### 3.3 Funções para o N8N

Todas `security definer`, `set search_path = ''`, `revoke execute ... from public, anon, authenticated`,
`grant execute ... to service_role`. O teste confirma que pessoa logada e visitante recebem `42501`.

| Função                                                               | Usada por      | O que faz                                                                                                                            |
| -------------------------------------------------------------------- | -------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `n8n_notification_targets()`                                         | alertas, dicas | Uma linha por pessoa com alguma automação ligada: `user_id`, `email`, `timezone`, flags, `lead_days`, `alert_hour`.                  |
| `n8n_due_digest(p_user_id, p_today, p_days)`                         | alertas        | `{ user_id, today, count, total, items[] }` com lançamentos pendentes e faturas que vencem em até `p_days` ou atrasaram até 30 dias. |
| `n8n_claim_notification(user, canal, chave, título, corpo, payload)` | alertas        | Reserva o envio (insert com `on conflict do nothing`): `{ claimed, id }`. O N8N só envia se `claimed`.                               |
| `n8n_release_notification(p_id)`                                     | alertas        | Apaga a reserva quando o envio falhou (a rodada seguinte tenta de novo).                                                             |
| `n8n_category_totals(p_user_id, p_from, p_to, p_week)`               | dicas          | **Só totais** por categoria no período + `has_tips_for_week`. Nunca descrição de lançamento (§6 do planejamento).                    |
| `n8n_claim_import_jobs(p_limit)`                                     | extrato        | Reserva atômica (`for update skip locked`): `pending` (ou `processing` parado há 15 min) vira `processing`.                          |
| `n8n_save_import_rows(p_job_id, p_rows)`                             | extrato        | Grava as linhas (até 5000), sugere categoria, põe o job em `ready`. Devolve a quantidade.                                            |
| `n8n_fail_import_job(p_job_id, p_message)`                           | extrato        | Marca `error` com a mensagem (pt-BR) que a pessoa vai ver.                                                                           |
| `n8n_yield_investments()`                                            | rentabilidade  | Investimentos com indexador de quem ligou `yield_enabled`.                                                                           |
| `n8n_apply_yields(p_updates)`                                        | rentabilidade  | Aplica `[{ id, current_amount, date }]`, idempotente por data. Devolve quantos mudaram.                                              |

**Regra de fatura (replicada de `src/lib/invoices.ts`).** `n8n_due_digest` **reaproveita** as funções do agente
`banco` (`private.invoice_closing_date` e `private.invoice_due_date`, que já replicam `closingDateOf`/`dueDateOf`),
para existir uma só cópia da regra em SQL: regra mais recente de `card_rules` com `from_invoice_month <=` o mês da
fatura (senão a do cartão); vencimento no mesmo mês se `due_day > closing_day`, senão no seguinte; dia 31 em mês curto
vira o último dia. Fatura = soma dos lançamentos de crédito por `(card_id, invoice_month)` sem linha em
`invoice_payments`. **Só entra fatura já fechada** (hoje >= fechamento) e com total > 0: antes disso o total ainda
muda.

**Escolha de projeto: um resumo por dia.** Em vez de um aviso por item, sai um resumo diário por canal enquanto houver
algo vencendo/atrasado (atraso conta até 30 dias, para não incomodar para sempre). A chave de deduplicação é o dia
local, então rodar duas vezes nunca duplica.

**Sugestão de categoria no extrato.** Para cada linha, usa a categoria mais usada pela pessoa para a **mesma descrição**
(sem diferenciar maiúsculas), do tipo certo (saída → despesa, entrada → receita) e não arquivada. Sem histórico, fica
sem categoria e a pessoa escolhe na revisão.

### 3.4 Rentabilidade: o que o front precisa

`investments` ganhou (migration `...200200`): `yield_index` (`'cdi' | 'selic'`, `null` = o N8N não toca),
`yield_rate numeric(7,2)` (% do indexador: `100` = 100% do CDI, `110.5` = 110,5%; 0 < taxa <= 1000) e
`yield_updated_at date` (data da última taxa aplicada). `yield_index` e `yield_rate` andam juntos (CHECK).

O formulário de investimento (outro agente) precisa de: **Indexador** (Nenhum / CDI / Selic) e **% do indexador**
(obrigatório quando há indexador); `yield_updated_at` é só informativo. Mapeamento para o TS: `yieldIndex`,
`yieldRate`, `yieldUpdatedAt` (acréscimo a `Investment` e ao schema Zod; o mock pode ignorar). Quem edita
`current_amount` na mão continua podendo: o N8N parte do valor que estiver lá.

### 3.5 Contrato esperado da confirmação do extrato (agente `sync`)

Esta RPC **não é minha** e não existe ainda. O que o banco já garante e o que ela deve fazer:

- `public.confirm_import(p_job_id uuid, p_account_id uuid, p_payment ...)` ou similar, **`security invoker`** (vale a
  RLS de quem chama, como as outras RPCs), `set search_path = ''`, uma transação.
- Só aceita job da própria pessoa com `status = 'ready'` (senão `P0C01`, "ConflictError").
- Para cada `import_rows` com `selected = true` do job: exige `category_id` (senão `P0V01` com `hint` = `categoryId`),
  conta de destino não arquivada, e cria o lançamento pela mesma rotina de `create_transactions`: `amount < 0` →
  `kind = 'variable'`; `amount > 0` → `kind = 'income'`; `amount` gravado como valor absoluto; `payment_method`
  `pix` (ou o escolhido), `status = 'paid'`, `account_id` = a conta escolhida.
- Deduplicação sugerida: pular linha que já tem lançamento com mesma data, mesma conta, mesmo valor e mesma descrição
  (`transactions` não tem coluna para `external_id`; se o `sync` quiser dedupe exato, precisa propor a coluna).
- No fim: `import_jobs.status = 'confirmed'` (a pessoa já tem `update (status)` para isso) e devolver quantas linhas
  entraram e quantas foram puladas.
- Fluxo do front: gerar `uuid`; `storage.upload('<user_id>/<uuid>.csv', file, { contentType })`; `insert into import_jobs
(kind, storage_path, original_name, account_id)`; assinar Realtime em `import_jobs`/`import_rows` (já estão na
  publicação); quando `ready`, listar `import_rows` do job; quando `error`, mostrar `error_message` e oferecer "tentar de
  novo" (`update import_jobs set status = 'pending'`).

## 4. Os 4 workflows

Todos: `active: false`, tag `focus-na-grana`, fuso `America/Sao_Paulo`, sem credencial nem URL real. O primeiro nó
depois do gatilho é **Configuração**, onde fica a URL do Supabase (`SUPABASE_URL_AQUI`; o `n8n-publicar.mjs` troca
pelo valor de `VITE_SUPABASE_URL` do `.env.local`, se existir). Cada workflow tem uma nota ("Como funciona") no topo.

### Credenciais que você precisa criar no N8N (nomes exatos)

| Credencial no N8N (tipo)                            | Para quê                                                                       | Onde pegar                                                            |
| --------------------------------------------------- | ------------------------------------------------------------------------------ | --------------------------------------------------------------------- |
| `Supabase service_role (Focus na Grana)` (Supabase) | todos. **Host** = URL do projeto; **Service Role Secret** = chave service_role | Supabase > Project Settings > API (a `service_role`, nunca a pública) |
| `SMTP (Focus na Grana)` (SMTP)                      | alertas por e-mail                                                             | seu provedor de e-mail                                                |
| `Telegram (Focus na Grana)` (Telegram API)          | alertas por Telegram                                                           | token do bot, criado com o @BotFather                                 |
| `Anthropic (Focus na Grana)` (Anthropic)            | dicas do Fox                                                                   | chave da API da Anthropic                                             |

Depois de publicar: abra cada workflow, confira os nós com triângulo vermelho, escolha a credencial certa
(se não casar sozinho pelo nome), edite o remetente no nó Configuração dos alertas e só então ative.

### a) Alertas de vencimento

- **Gatilho:** cron `5 * * * *` (todo hora, minuto 5).
- **Passo a passo:** `Configuração` → `Quem recebe automações` (RPC `n8n_notification_targets`) → `Quem está na hora`
  (Code, `isAlertWindow`: da hora configurada até 3 h depois, no fuso da pessoa; precisa ter canal) → `Itens a vencer`
  (RPC `n8n_due_digest` com a data local e a antecedência) → `Montar mensagens` (Code: uma mensagem por canal; some
  quem não tem item) → `Reservar envio` (RPC `n8n_claim_notification`) → `Reservou?` → `É e-mail?` → `Enviar e-mail`
  ou `Enviar Telegram`. Se o envio falhar, a saída de erro vai para `Liberar reserva` (a próxima hora tenta de novo).
- **Por que "janela de 3 horas" e não "hora exata":** se o N8N estiver fora do ar às 8h, o alerta sai às 9h. O banco
  deduplica por dia, então nunca sai duas vezes.
- **Grava:** `notifications` (a reserva). Lê: `notification_settings`, `profiles`, `transactions`, `cards`, `card_rules`,
  `invoice_payments`.
- **Testar ponta a ponta:** (1) no Supabase, crie uma linha em `notification_settings` da sua conta com
  `alerts_enabled = true`, `alert_hour` = a hora de agora e `email_enabled = true`; (2) crie um lançamento pendente de
  despesa com data de amanhã; (3) no N8N, **Execute workflow** (manual); (4) o e-mail chega e aparece uma linha em
  `notifications`; (5) execute de novo: nada novo é enviado (deduplicação). Para Telegram: `telegram_chat_id` (número
  do chat com o bot) e `telegram_enabled = true`.

### b) Dicas do Fox por IA

- **Gatilho:** cron `0 9 * * 1` (segunda, 9h).
- **Passo a passo:** `Configuração` → `Quem recebe automações` → `Quem ligou as dicas` (Code: `ai_tips_enabled`, período
  de 30 dias, semana ISO) → `Totais por categoria` (RPC `n8n_category_totals`) → `Montar pedido` (Code: pula quem já
  tem dicas da semana e quem não tem despesa; monta o corpo da API) → `Pedir dicas à IA` (HTTP `POST
https://api.anthropic.com/v1/messages`, modelo `claude-haiku-5-5`, credencial Anthropic, 2 tentativas) → `Validar
dicas` (Code) → `Gravar dicas` (insert em `fox_messages`, `on conflict do nothing`).
- **O que vai para a IA:** só o período, o total de receitas e despesas e, por categoria, nome, tipo, total em reais e %
  das despesas. **Nunca** descrição de lançamento, conta, cartão ou nome da pessoa. O prompt do Fox pede 3 a 5 dicas
  curtas em pt-BR e proíbe conselho de investimento.
- **Validação:** o texto precisa ser JSON com `tips`; cada dica com título (até 80) e corpo (até 400); dica com link,
  `<`/`>` ou verbo de compra/venda perto de ativo é descartada; menos de 3 válidas = nada é gravado.
- **Testar:** `ai_tips_enabled = true` na sua conta, ter lançamentos nos últimos 30 dias, **Execute workflow**; 3 a 5
  linhas em `fox_messages`. Executar de novo não cria nada (já tem dicas da semana).

### c) Importação de extrato

- **Gatilho:** cron a cada minuto (`* * * * *`). Só as execuções com erro ficam no histórico do N8N.
- **Passo a passo:** `Configuração` → `Reservar importações` (RPC `n8n_claim_import_jobs`, até 5) → `Tem envio?`
  (se vier vazio, para) → `Baixar arquivo` (GET `/storage/v1/object/extratos/<path>`, resposta binária) → `Ler extrato`
  (Code por item: decodifica UTF-8, ou Windows-1252 se não for UTF-8 válido; lê CSV ou OFX **pelo conteúdo**, mesmo se
  o arquivo veio com a extensão trocada) → `Leu o extrato?` → `Gravar linhas` (RPC `n8n_save_import_rows`, status
  `ready`) ou `Marcar erro de leitura` (RPC `n8n_fail_import_job` com a mensagem). Se gravar falhar: `Marcar erro ao
gravar`.
- **Formatos aceitos:** separador `;`, `,` ou tab (detectado); linhas de cabeçalho do banco antes dos títulos; data
  `dd/mm/aaaa`, `dd-mm-aaaa`, `dd.mm.aaaa`, `aaaa-mm-dd`; valor `1.234,56`, `-1.234,56`, `R$ 1.234,56`, `12.34`,
  `(10,00)`, `10,00-`, `10,00 D/C`; uma coluna de valor **ou** débito/crédito **ou** valor + coluna de tipo; OFX 1.x
  (SGML) e 2.x (XML). Linhas de "saldo"/"total" são ignoradas. Limite: 5000 linhas.
- **Sinal:** o sinal é o do arquivo (negativo = saída). **Extratos de cartão de crédito que trazem compras como valor
  positivo** vêm com o sinal invertido: a tela de revisão (agente `sync`) deve oferecer "inverter sinais".
- **Mensagens de erro (pt-BR):** "Não encontrei as colunas de data e valor...", "Não achei nenhum lançamento...",
  "O arquivo tem mais de 5000 lançamentos...", "Não consegui ler este arquivo...".
- **Testar:** crie um CSV fictício (`Data;Descrição;Valor` / `01/12/2026;Mercado;-45,90`), envie ao bucket `extratos`
  em `<seu user_id>/teste.csv` (painel do Supabase) e insira um `import_jobs` `pending` com o `storage_path`;
  em até 1 minuto (ou **Execute workflow**) o job vira `ready` e aparecem as linhas em `import_rows`. Com um arquivo
  inválido, vira `error` com a mensagem.

### d) Rentabilidade

- **Gatilho:** cron `0 10 * * 1-5` (dias úteis, 10h).
- **Passo a passo:** `Configuração` → `Taxa CDI` (GET `api.bcb.gov.br/dados/serie/bcdata.sgs.12/dados/ultimos/1?formato=json`)
  → `Taxa Selic` (série 11) → `Investimentos com indexador` (RPC `n8n_yield_investments`) → `Calcular rendimento` (Code:
  `valor × (1 + taxa diária do indexador × % do indexador)`, arredondado ao centavo) → `Gravar rendimentos` (RPC
  `n8n_apply_yields`). As duas chamadas ao Banco Central tentam 3 vezes.
- **Idempotência:** cada investimento só recebe uma taxa **por data** (`yield_updated_at`). Rodar duas vezes no dia, ou
  no fim de semana (a última taxa continua a de sexta), não rende em dobro.
- **Limites conhecidos:** se o N8N ficar parado alguns dias úteis, **esses dias não são recuperados** (a API é chamada
  com `ultimos/1`); para recuperar seria preciso buscar a série por intervalo. Também não calcula IR, IOF nem
  come-cotas: é uma estimativa de rendimento bruto. Só `cdi` e `selic`; ações/cripto ficam de fora (planejamento §7.1).
- **Testar:** em um investimento seu, `yield_index = 'cdi'`, `yield_rate = 100`; `yield_enabled = true` em
  `notification_settings`; **Execute workflow**; o `current_amount` sobe uns 0,05% e `yield_updated_at` fica com a
  data da taxa. Executar de novo não muda nada.

## 5. Publicar no N8N

```
node scripts/with-env.mjs node scripts/n8n-publicar.mjs --dry-run   # só lê: workflows e tags; diz o que faria
node scripts/with-env.mjs node scripts/n8n-publicar.mjs             # cria/atualiza, sempre desativados
```

Lê `N8N_API_URL` e `N8N_API_KEY` do ambiente (nunca imprime), garante a tag `focus-na-grana`, procura cada workflow
pelo **nome** exato (cria se não existe, atualiza se existe), envia só `name`, `nodes`, `connections` e `settings` e
aplica a tag pelo endpoint de tags. Se o workflow estava ativo, **desativa** antes de atualizar. Não usa pastas nem
projetos. Mostra só nomes e ids.

`--dry-run` rodado nesta máquina: conexão ok, 347 workflows na instância, tag `focus-na-grana` ainda não existe,
criaria os 4 workflows. **Nada foi publicado.**

## 6. Segurança e privacidade

- Nenhum segredo no repo: os JSON só têm nomes de credencial, `SUPABASE_URL_AQUI` e URLs públicas (Anthropic e Banco
  Central). `workflows.test.ts` falha se aparecer `eyJ...`, `sk-ant-`, `supabase.co`, e-mail fora de `exemplo.com`,
  token de bot ou id de credencial.
- `service_role` só na credencial do N8N. As funções `n8n_*` não são chamáveis por `anon` nem `authenticated` (testado).
- Para o LLM vão só totais por categoria. As execuções do N8N guardam e-mails, chat ids e valores nos dados de execução:
  é a sua instância, mas vale limitar a retenção (variáveis `EXECUTIONS_DATA_*` do N8N). O workflow de importação não
  guarda execuções com sucesso.
- Os arquivos de extrato ficam no Storage até a pessoa apagar. **Pendência para o orquestrador/`auth`:** `delete_account()`
  apaga as linhas, mas **não os arquivos** do bucket `extratos/<user_id>/` (isso exige a API do Storage, não SQL). Excluir
  a pasta antes de chamar `delete_account()` (no front, com a sessão da pessoa) ou numa função de borda.
- Telegram: `parse_mode` não é usado (texto puro), então descrições com `*` ou `_` não quebram a mensagem.

## 7. Testes e resultado

| O quê                             | Onde / como rodar                                                                            | Resultado nesta branch                                                                                                                |
| --------------------------------- | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Libs, JSON e nós Code (94 testes) | `npm test` (`src/n8n/*.test.ts`)                                                             | verde                                                                                                                                 |
| Banco (43 testes)                 | `npm run test:sql` (`supabase/tests/automacoes.test.ts`), **só depois do merge com `banco`** | verde numa cópia temporária da minha branch **mesclada** com `feat/fase-2-banco`: 43/43, mais `typecheck` e `lint` do projeto inteiro |

Na minha branch isolada, `npm run lint` acusa só `supabase/tests/automacoes.test.ts`: o arquivo importa
`./pglite` e `@electric-sql/pglite`, que chegam com a branch do `banco` (e o `tsconfig` de `supabase/tests/`). Com as
duas branches juntas, está verde.

O que os testes de banco cobrem: RLS com duas contas em todas as tabelas novas (leitura, escrita, update/delete de
outra pessoa, colunas permitidas), `CHECK`s e FKs compostas, políticas do Storage (pasta, extensão, update), as 10
funções (`service_role` x `authenticated` x `anon`), a regra de vencimento (pendentes, faturas fechadas/abertas/pagas,
janela, atraso máximo de 30 dias), deduplicação de alertas, reserva atômica de importação (incluindo job parado),
sugestão de categoria, rentabilidade idempotente, "só totais" nas dicas e exclusão de conta em cascata.

## 8. Dependências do schema do `banco` (conferido contra a branch dele em 17/12/2026)

Usa: `public.set_updated_at()`, `profiles.timezone`, `accounts`/`categories` com `unique (user_id, id)`,
`categories.kind/archived/name`, `transactions` (`description`, `category_id`, `payment_method`, `status`, `kind`,
`card_id`, `invoice_month`, `amount`, `date`), `cards.nickname`, `card_rules`, `invoice_payments`, `investments`
(`current_amount`, `type`...), `private.invoice_closing_date/invoice_due_date` e a publicação `supabase_realtime`.
Se o `banco` renomear qualquer um deles, ajustar as migrations `...2000`, `...2003` e o teste.

## 9. Pendências e pedidos

1. **`package.json` (orquestrador):** sugiro os scripts `"n8n:gerar": "node scripts/n8n-gerar.mjs"`,
   `"n8n:publicar": "node scripts/with-env.mjs node scripts/n8n-publicar.mjs"` (e `--dry-run` por argumento).
2. **Front (agente `sync`):** tela de automações (liga/desliga, canais, antecedência, hora, chat id do Telegram), upload
   do extrato + revisão + a RPC de confirmação (§3.5), Fox mostrando `fox_messages` (não lidas e não vencidas),
   campos de indexador/% no cadastro de investimento (§3.4) e, em `src/types`, `Investment.yieldIndex/yieldRate`.
3. **Aplicar no Supabase remoto:** as 4 migrations `2026121720xxxx` rodam depois das do `banco`. Rodar `get_advisors`
   (segurança e performance) em seguida; esperado: nenhum alerta novo (RLS em tudo, funções `security definer` com
   `search_path` vazio e fechadas).
4. **No N8N:** criar as 4 credenciais, publicar, escolher as credenciais nos nós, ativar uma automação por vez e fazer
   o teste ponta a ponta de cada uma (seções 4a a 4d).
5. **Conferir no N8N de verdade** (não consegui, só li a lista): os parâmetros dos nós foram escritos para as versões
   `scheduleTrigger 1.2`, `set 3.4`, `httpRequest 4.2`, `if 2.2`, `code 2`, `emailSend 2.1`, `telegram 1.2`. Se o N8N
   da sua instância reclamar de algum campo ao abrir, ajuste o nó, exporte e traga a diferença para `scripts/n8n-gerar.mjs`.
6. **Atrasos da rentabilidade** não são recuperados (ver 4d) e **extratos de cartão** podem precisar de "inverter
   sinais" (ver 4c).
7. `delete_account()` não apaga arquivos do Storage (ver §6).
