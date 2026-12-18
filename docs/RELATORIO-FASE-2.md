# Relatório da Fase 2 — Supabase + N8N

> Escrito pelo orquestrador. Ficam em aberto só os itens da publicação (seção 7), que dependem do banco remoto.

Na Fase 1 o Focus na Grana era um front completo com dados fictícios no navegador. Na Fase 2 cada pessoa entra com a
própria conta, os dados ficam num Postgres no Supabase, protegidos por RLS, e quatro automações do N8N rodam fora do
navegador. **As telas não mudaram de lugar**: só a implementação de `src/services` foi trocada. O modo demonstração
continua de pé para quem clona o repositório público.

## 1. Arquitetura

```mermaid
flowchart LR
  subgraph Navegador
    UI[Telas React] --> Q[TanStack Query]
    Q --> S{src/services}
    S -- VITE_DATA_SOURCE=mock --> M[mock: localStorage]
    S -- api --> A[src/services/api]
    L[src/lib: faturas, saldos, projeção, metas, score] --- A
    L --- M
  end
  A -- REST + RLS --> PG[(Postgres no Supabase)]
  A -- RPC: operações de várias linhas --> PG
  PG -- Realtime --> Q
  A -- upload do extrato --> ST[(Storage: extratos)]
  subgraph N8N [N8N na VPS]
    W1[Alertas de vencimento]
    W2[Dicas do Fox por IA]
    W3[Importação de extrato]
    W4[Rentabilidade]
  end
  N8N -- service_role, funções n8n_* --> PG
  W3 -- lê arquivo --> ST
  W2 -- só totais por categoria --> LLM[API da Anthropic]
  W4 -- CDI e Selic --> BCB[API do Banco Central]
```

Três regras guiaram o desenho:

1. **Os cálculos ficam em `src/lib`.** Fatura, saldo, projeção, ritmo de meta e score já tinham testes. Reescrever em
   SQL duplicaria regra. O front carrega um retrato dos dados (`loadSnapshot`) e calcula no navegador.
2. **Operação de várias linhas é uma função do Postgres (RPC).** Uma compra em 10x são 10 linhas: entram todas ou
   nenhuma.
3. **O navegador nunca fala com o N8N.** O app grava uma linha (ex.: "importação pedida") e o N8N a encontra. Não há URL
   de webhook no front nem no repositório. Se o N8N cair, só as automações param.

## 2. Como o trabalho foi dividido entre agentes

Um orquestrador (Claude Opus 5.5) planejou, delegou, integrou e revisou. Sete agentes (Claude Sonnet 5.5, esforço alto)
escreveram o código, cada um na **sua worktree e branch**, a partir da base `feat/fase-2`. Detalhes e regras em
`docs/fase-2/ORQUESTRACAO.md`; o relatório de cada agente em `docs/fase-2/agentes/`.

| Leva | Agente       | Entregou                                                                                                                               |
| ---- | ------------ | -------------------------------------------------------------------------------------------------------------------------------------- |
| 1    | `banco`      | 17 tabelas, RLS, FKs compostas, triggers, 24 RPCs, catálogos, seed, testes de SQL em PGlite                                            |
| 1    | `auth`       | `/entrar`, `/cadastro`, `/esqueci-senha`, `/redefinir-senha`, rotas protegidas, sair, excluir conta                                    |
| 1    | `regras`     | Mês financeiro (`monthStartDay`), fuso, patrimônio com fatura aberta, fatura atual, fim do `theme`                                     |
| 1    | `automacoes` | Tabelas das automações, Storage, 10 funções `n8n_*`, 4 workflows e o script que os publica                                             |
| 1    | `contrato`   | Suíte de testes de serviço que roda nas duas implementações, importação de dados, "sem conexão"                                        |
| 2    | `api`        | `src/services/api/` completo (REST + RPCs), "hoje" injetável nas RPCs, cálculos compartilhados com o mock, indexador dos investimentos |
| 2    | `sync`       | Realtime, oferta para importar os dados do navegador, telas das automações, revisão e confirmação do extrato (`confirm_import`)        |

**Como evitar que agentes paralelos se atropelem** (o que funcionou):

- **Contratos escritos antes do código.** O `banco` escreveu `docs/fase-2/BANCO.md` cedo; o `automacoes` e o `api`
  leram dele. A API do harness de testes (`createTestDb()`, `asUser()`) foi combinada no disparo, então o
  `automacoes` escreveu testes contra um arquivo que ainda não existia.
- **Donos por arquivo.** Só um agente por leva mexia em `package.json`; migrations com faixas de timestamp por agente
  (`…171…` banco, `…172…` automações, `…173…` api, `…174…` sync).
- **Mensagens iguais nos dois lados.** A importação recusa conta com dados com o mesmo texto no mock e na RPC.
- **`git mv` para mover testes.** O `contrato` moveu os testes de serviço enquanto o `regras` os editava; o git
  detectou o rename e o merge entrou sem conflito.
- **Integração contínua pelo orquestrador.** Cada agente que terminava entrava em `feat/fase-2` com typecheck, lint e
  testes rodados de novo. Na Leva 1 os cinco merges entraram sem conflito; só dois testes de SQL precisaram de ajuste,
  porque contavam tabelas e funções exatas e as automações somaram mais.

## 3. Decisões

| Tema                     | Decisão                                                                                               |
| ------------------------ | ----------------------------------------------------------------------------------------------------- |
| Onde fica a lógica       | CRUD direto (REST + RLS), operações de várias linhas em RPC, cálculos em `src/lib`                    |
| Tema × textura do cartão | Só a textura; o brilho do cartão vem dela                                                             |
| Modo demonstração        | `VITE_DATA_SOURCE=mock`, padrão quando não há `VITE_SUPABASE_URL`                                     |
| Patrimônio               | Desconta as faturas em aberto                                                                         |
| "Fatura atual"           | A próxima a vencer                                                                                    |
| Recorrência              | 12 ocorrências                                                                                        |
| Fuso                     | `timezone` nas Configurações, padrão `America/Sao_Paulo`; "hoje" e "atrasado" seguem esse fuso        |
| Mês financeiro           | De D até D−1 do mês seguinte; faturas continuam pelo mês de fechamento e pesam no mês do vencimento   |
| Login                    | E-mail + senha e link mágico; confirmação de e-mail; senha mínima 8. Google fica para depois          |
| Ambientes                | Supabase local no Docker do WSL para desenvolver e testar; projeto remoto recebe as migrations no fim |
| Importação de dados      | Só numa conta vazia; ids regerados (`md5(user_id:id_antigo)`) porque `id` é chave global              |

## 4. Banco e RLS

Resumo do que o `banco` explica em `docs/fase-2/agentes/banco.md` (contrato completo em `docs/fase-2/BANCO.md`).

**Quatro camadas de defesa**, da mais forte para a mais fraca:

1. **RLS** em todas as tabelas: `user_id = (select auth.uid())`. A chave pública do app não dá acesso a nada sem isso.
2. **Restrições**: centavos positivos, `last4` com 4 dígitos, crédito sempre com cartão e fatura, fatura paga uma vez.
   Valem até para `INSERT` direto pelo REST.
3. **Triggers**: compra de fatura paga não muda, contador de parcelas da dívida, tipo de categoria já usada.
4. **RPCs** atômicas, `security invoker` (a RLS vale dentro delas) e `search_path = ''`. Só `delete_account()` é
   `security definer`, e confere `auth.uid()` na primeira linha.

Dois detalhes que valem a aula:

- **FK composta `(user_id, x_id)`.** A RLS esconde a categoria da pessoa A, mas uma FK simples é checada sem RLS: a
  pessoa B conseguiria gravar um lançamento apontando para ela. Com a FK composta o banco recusa.
- **`execute` revogado de `anon`.** No Postgres toda função nasce executável por todos. Uma migration revoga de
  `public`/`anon` e um teste varre `pg_proc` para provar. As funções `n8n_*` só rodam com `service_role`.

**Testes de banco** (`npm run test:sql`, PGlite = Postgres em WebAssembly, sem Docker): 132 testes cobrindo RLS com
duas contas em todas as tabelas e RPCs, restrições, cada RPC, a importação do seed real da Fase 1, Storage e funções do
N8N. Depois, as 15 migrations e o seed foram aplicados num **Postgres 17 real** (Supabase local): advisors sem alerta e
um teste de fumaça com login de verdade (B não lê nem altera nada de A; visitante não lê tabela nem chama RPC).

## 5. Automações do N8N

Todas rodam na VPS (licença Community), foram criadas pela API **desativadas**, com a tag `focus-na-grana`, e estão
exportadas em `n8n/` sem credenciais. A lógica dos nós Code mora em `n8n/lib/*.mjs`, com testes; um gerador
(`npm run n8n:gerar`) cola a mesma lógica nos JSON e um teste falha se as cópias divergirem.

| Workflow              | Gatilho                 | O que faz                                                                                                                                                                                                                   |
| --------------------- | ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Alertas de vencimento | De hora em hora         | Para quem está na hora local escolhida, junta lançamentos pendentes e faturas que vencem nos próximos N dias e manda por e-mail ou Telegram. Reserva o envio no banco antes de mandar: nunca sai duas vezes no mesmo dia.   |
| Dicas do Fox por IA   | Segunda, 9h             | Manda à API da Anthropic (`claude-haiku-5-5`) **só totais por categoria** dos últimos 30 dias e grava 3 a 5 dicas curtas em `fox_messages`. Valida o JSON e descarta dica com link ou conselho de compra de ativo.          |
| Importação de extrato | A cada minuto (polling) | Reserva os pedidos pendentes de forma atômica, baixa o arquivo do Storage, lê CSV (vários formatos de banco brasileiro) ou OFX e grava as linhas para revisão. **Nunca cria lançamento**: quem confirma é a pessoa, no app. |
| Rentabilidade         | Dias úteis, 10h         | Busca CDI (série 12) e Selic (série 11) no Banco Central e atualiza o valor dos investimentos com indexador. Uma taxa por dia, então rodar duas vezes não rende em dobro.                                                   |

**Prints:** entram quando as credenciais estiverem cadastradas no N8N e os workflows forem ativados (depois das migrations no remoto). Até lá, a descrição acima e os JSON em `n8n/` são a referência.

## 6. Testes

| Suíte                | Onde roda                       | Situação                                       |
| -------------------- | ------------------------------- | ---------------------------------------------- |
| `npm test`           | mock + `src/lib` + N8N (vitest) | 719 verdes                                     |
| `npm run test:sql`   | PGlite (Postgres em WASM)       | 151 verdes                                     |
| `npm run test:db`    | Supabase local (Docker no WSL)  | 108 verdes (a mesma suíte de contrato do mock) |
| Advisors do Supabase | Supabase local, 18 migrations   | Sem alerta                                     |

Também conferido no navegador, contra o Supabase local: cadastro com confirmação por e-mail (Mailpit), login, Dashboard
com os dados do seed, compra parcelada caindo nas faturas certas, e o Realtime atualizando o Dashboard sozinho quando
um lançamento é gravado por fora do app.

O critério de pronto da Fase 2 é a **mesma suíte de serviços** passar no mock e no Supabase: mesmo comportamento, mesmos
erros, mesmas mensagens. Ela foi escrita pelo `contrato` antes de existir a implementação Supabase, e pegou dois bugs
reais na primeira rodada do `api`: o PostgREST devolve 500 para as exceções de validação (o erro virava "Sem conexão") e
a ordem dos lançamentos no `exportAll`.

### Revisão de segurança

Um revisor independente (skill `security-audit`, somente leitura) achou uma falha **crítica** antes de qualquer coisa ir
ao ar: o caminho do extrato aceitava `../` e `?`, e o N8N baixa o arquivo com a `service_role`. Com uma conta qualquer
dava para fazer o workflow ler os lançamentos de todo mundo e devolvê-los como linhas do próprio extrato. A correção
(`20261217500000_seguranca_revisao.sql` + barreira no workflow) fecha o formato do caminho, só reserva arquivo que
existe, limita a fila a 3 extratos, controla as transições de status, tira todo privilégio do visitante e deixa
alertas, dicas e linhas do extrato só para o N8N. Cada achado corrigido tem teste em `supabase/tests/seguranca.test.ts`.

Um efeito colateral virou lição: tirar `profiles` da publicação do Realtime (o DELETE não passa pela RLS e leva o id)
fez o canal inteiro cair em silêncio, porque o front ainda assinava a tabela. Os testes unitários usavam um cliente
falso e não viram; o teste no navegador viu.

## 7. Publicação

**Banco remoto (projeto `bussltozdttwsxjbdmkt`):** as 18 migrations foram aplicadas com `supabase db push` pelo Session
pooler, sem o seed (as contas de teste ficam só no banco local). Advisors sem alerta. Checagem pela API pública com a
chave anon: visitante não lê nenhuma tabela, não chama `delete_account` nem as funções `n8n_*` e não envia arquivo
para o bucket `extratos`.

Falta:

1. Painel do Supabase → Authentication → URL Configuration: Site URL e Redirect URLs com o domínio da Vercel. Em
   Sign In / Providers → Email: confirmação de e-mail ligada e senha mínima de 8 (o `supabase/config.jsonc` vale só
   para o banco local).
2. Projeto na Vercel com `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` (só essas; a `service_role` nunca vai para o
   front).
3. Credenciais no N8N e ativação dos workflows.

## 8. O que ficou pendente

- Os workflows nunca rodaram de verdade no N8N (só os testes da lógica e a simulação no banco local).
- Rentabilidade não recupera dias úteis em que o N8N ficou parado.
- Telegram: o chat informado não é verificado. Vincular por código de uso único.
- `import_app_data` gera os ids novos de forma previsível (`md5(user_id:id)`); usar um sal aleatório.
- `yield_updated_at` pode ser alterado pela pessoa; deveria ser só do N8N.
- `import_app_data` não importa o indexador dos investimentos (o JSON da Fase 1 não tem o campo).
- Relatórios e faturas leem o retrato inteiro a cada chamada; serve para alguns milhares de lançamentos por pessoa.
- Bundle principal acima de 500 kB (supabase-js); carregar sob demanda.
- Grade de Fixas, série diária da carteira e metas ainda usam o mês de calendário (só difere com início ≠ dia 1).
- Avisos de higiene do `supabase db lint` (marcadores IMMUTABLE/STABLE e variáveis sem uso nas funções).
- Login com Google.

## 9. Roteiro de apresentação (10 minutos)

| Tempo | Mostrar                                                                                                             |
| ----- | ------------------------------------------------------------------------------------------------------------------- |
| 0–1   | O problema: Fase 1 era só no navegador. Objetivo: conta própria, dados protegidos, automações. Diagrama da §1.      |
| 1–3   | Orquestração: a tabela de agentes, worktrees, contratos escritos antes do código, merges sem conflito.              |
| 3–5   | Banco e RLS: abrir o Studio, mostrar uma política e a FK composta; rodar `npm run test:sql` (6 s, 132 testes).      |
| 5–7   | App ao vivo: cadastro, e-mail no Mailpit, login, lançamento parcelado aparecendo na fatura, duas abas em sincronia. |
| 7–9   | N8N: os 4 workflows na pasta, abrir a importação de extrato e mostrar o caminho CSV → revisão → confirmação.        |
| 9–10  | Modo demonstração ainda funcionando sem conta, o que ficou pendente e próximos passos.                              |
