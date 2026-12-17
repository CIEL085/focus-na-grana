# Relatório da Fase 2 — Supabase + N8N

> Rascunho do orquestrador. As seções marcadas com **(a completar)** dependem da Leva 2 (`api`, `sync`) e da
> publicação (Etapa 6).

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

| Leva | Agente       | Entregou                                                                                            |
| ---- | ------------ | --------------------------------------------------------------------------------------------------- |
| 1    | `banco`      | 17 tabelas, RLS, FKs compostas, triggers, 24 RPCs, catálogos, seed, testes de SQL em PGlite         |
| 1    | `auth`       | `/entrar`, `/cadastro`, `/esqueci-senha`, `/redefinir-senha`, rotas protegidas, sair, excluir conta |
| 1    | `regras`     | Mês financeiro (`monthStartDay`), fuso, patrimônio com fatura aberta, fatura atual, fim do `theme`  |
| 1    | `automacoes` | Tabelas das automações, Storage, 10 funções `n8n_*`, 4 workflows e o script que os publica          |
| 1    | `contrato`   | Suíte de testes de serviço que roda nas duas implementações, importação de dados, "sem conexão"     |
| 2    | `api`        | `src/services/api/` completo, troca de implementação, indexador dos investimentos **(a completar)** |
| 2    | `sync`       | Realtime, importar dados do navegador, telas das automações, revisão do extrato **(a completar)**   |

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

**Prints:** **(a completar)** depois que as credenciais forem configuradas no N8N.

## 6. Testes

| Suíte                | Onde roda                       | Situação                      |
| -------------------- | ------------------------------- | ----------------------------- |
| `npm test`           | mock + `src/lib` + N8N (vitest) | 676 verdes após a Leva 1      |
| `npm run test:sql`   | PGlite (Postgres em WASM)       | 132 verdes após a Leva 1      |
| `npm run test:db`    | Supabase local (Docker no WSL)  | **(a completar)** com o `api` |
| Advisors do Supabase | Supabase local                  | Sem alerta                    |

O critério de pronto da Fase 2 é a **mesma suíte de serviços** passar no mock e no Supabase: mesmo comportamento, mesmos
erros, mesmas mensagens. Ela foi escrita pelo `contrato` antes de existir a implementação Supabase.

## 7. Publicação

**(a completar):** migrations no projeto remoto, configuração de login no painel, deploy na Vercel e domínio.

## 8. O que ficou pendente

**(a completar).** Já conhecido:

- Os workflows nunca foram abertos no editor do N8N; algum parâmetro de nó pode precisar de ajuste.
- Rentabilidade não recupera dias úteis em que o N8N ficou parado.
- Excluir a conta apaga as linhas, mas os arquivos de extrato no Storage precisam ser apagados pelo front antes.
- Grade de Fixas, série diária da carteira e metas ainda usam o mês de calendário (só difere com início ≠ dia 1).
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
