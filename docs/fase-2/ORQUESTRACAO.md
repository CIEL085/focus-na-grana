# Fase 2 — Como o trabalho foi dividido entre agentes

Documento vivo do orquestrador (Claude Opus 5.5). Cada agente é um Claude Sonnet 5.5 com esforço alto,
trabalhando na **sua própria worktree e branch**, a partir da branch base `feat/fase-2`. O orquestrador
integra (merge) tudo de volta em `feat/fase-2`, roda typecheck/lint/testes/build e abre o PR para `main`.

Fonte da verdade do escopo: `docs/PLANEJAMENTO-FASE-2.md`. Contratos gerais: `docs/CONTRATOS.md`.

## Decisões tomadas antes de começar (17/12/2026)

| #   | Decisão                    | Resposta                                                                                                                                                                                                                                         |
| --- | -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | Onde fica a lógica         | CRUD direto no Supabase (REST + RLS), operações de várias linhas em RPC, cálculos em `src/lib`.                                                                                                                                                  |
| 2   | Tema × textura do cartão   | Só a textura. O campo `theme` sai do cartão (tipos, Zod, cadastro, mock) e não vai para o banco.                                                                                                                                                 |
| 4   | Modo demonstração          | `VITE_DATA_SOURCE=mock` (padrão sem `VITE_SUPABASE_URL`). Ver `src/services/config.ts`.                                                                                                                                                          |
| 6   | Ambientes                  | Supabase local no Docker do WSL (Ubuntu), CLI Linux 3.7.0 em `~/.local/bin`, para dev e `test:db`. Testes rápidos de SQL em PGlite. O projeto remoto `bussltozdttwsxjbdmkt` recebe as migrations no fim (`npm run db:push` pelo Session pooler). |
| 8a  | Patrimônio e fatura aberta | O patrimônio **desconta** a fatura aberta dos cartões.                                                                                                                                                                                           |
| 8b  | "Fatura atual"             | É a **próxima a vencer** (a mais antiga não paga cujo vencimento ainda não passou).                                                                                                                                                              |
| 8c  | Recorrência                | Gerar **12 ocorrências** continua valendo.                                                                                                                                                                                                       |
| 9   | Fuso horário               | `America/Sao_Paulo` padrão, campo `timezone` nas Configurações.                                                                                                                                                                                  |

## Base comum (Etapa 0, feita pelo orquestrador)

- `@supabase/supabase-js` (dependência) e `supabase` CLI (devDependency).
- `supabase/config.jsonc` (gerado por `supabase init`), migrations em `supabase/migrations/`.
- `src/services/config.ts`: `DATA_SOURCE` e `isApiMode`.
- `src/services/api/client.ts`: `getSupabase()` (só a chave pública).
- `scripts/with-env.mjs`: roda comandos com o `.env.local` carregado, sem imprimir valores.
- `npm run db:push` / `db:lint`: aplicam/checam as migrations no projeto remoto via `SUPABASE_DB_URL`.
- `.env.example`: variáveis do front (`VITE_*`) e só-locais (`SUPABASE_DB_URL`, `SUPABASE_SERVICE_ROLE_KEY`,
  `N8N_API_URL`, `N8N_API_KEY`).

## Regras para todos os agentes

1. Trabalhe só na sua worktree (`.claude/worktrees/<nome>`) e branch (`feat/fase-2-<nome>`). Não mexa em
   `main` nem em `feat/fase-2`. Não faça push. Commits em Conventional Commits, em português, terminando com
   `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.
2. Só toque nos arquivos do seu escopo. Se precisar mudar algo fora dele, faça o mínimo e registre no seu
   relatório.
3. Repo público: nada de credencial, URL de webhook, e-mail ou dado real. Nunca leia nem imprima valores do
   `.env.local`.
4. Antes de terminar: `npm run typecheck`, `npm run lint`, `npm test` verdes na sua worktree.
5. Escreva o relatório do que fez em `docs/fase-2/agentes/<nome>.md` (o que, por quê, arquivos, como testar,
   pendências). Esse material vira a apresentação da aula.
6. Textos de interface e mensagens de erro em pt-BR, no mesmo tom da Fase 1.

## Agentes

| Leva | Agente       | Etapa do plano       | Escopo                                                                                                     |
| ---- | ------------ | -------------------- | ---------------------------------------------------------------------------------------------------------- |
| 1    | `banco`      | 1 (+RPCs da 3)       | Schema, RLS, índices, triggers, catálogos, RPCs, `seed.sql`, testes de banco (`test:db`).                  |
| 1    | `auth`       | 2                    | Telas `/entrar`, `/cadastro`, `/esqueci-senha`, `/redefinir-senha`, rotas protegidas, sair, excluir conta. |
| 1    | `regras`     | 5 + decisões 2, 8, 9 | `monthStartDay` em `src/lib`, patrimônio e fatura atual, `timezone`, remoção de `theme`.                   |
| 1    | `automacoes` | 7 (banco + N8N)      | Tabelas das automações, Storage, 4 workflows do N8N em `n8n/`.                                             |
| 1    | `contrato`   | 3 (testes) + 4 (UI)  | Suíte de contrato parametrizada, `data.importAppData`, banner "sem conexão".                               |
| 2    | `api`        | 3                    | `src/services/api/` completo (REST, RPCs, mappers, erros, `loadSnapshot`).                                 |
| 2    | `sync`       | 4 + 7 (front)        | Realtime, importação do navegador, telas das automações (alertas, dicas IA, extrato).                      |
| 3    | orquestrador | 6 + revisão          | Aplicar no Supabase, publicar no N8N e na Vercel, revisão de segurança, relatório final.                   |

## Status (atualizado pelo orquestrador)

| Agente       | Branch                   | Status                                                                                                            |
| ------------ | ------------------------ | ----------------------------------------------------------------------------------------------------------------- |
| `banco`      | `feat/fase-2-banco`      | Pronto e integrado (89 testes SQL; migrations aplicadas no Supabase local, advisors sem alerta).                  |
| `auth`       | `feat/fase-2-auth`       | Pronto e integrado (falta ponta a ponta com Supabase).                                                            |
| `regras`     | `feat/fase-2-regras`     | Pronto e integrado.                                                                                               |
| `automacoes` | `feat/fase-2-automacoes` | Pronto e integrado (43 testes SQL; 4 workflows em `n8n/`, ainda não publicados).                                  |
| `contrato`   | `feat/fase-2-contrato`   | Pronto e integrado (runner do Supabase espera o `api`).                                                           |
| `api`        | `feat/fase-2-api`        | Em andamento.                                                                                                     |
| `sync`       | `feat/fase-2-sync`       | Pronto e integrado (Realtime, importação do navegador, automações, `confirm_import`). Ligações no merge do `api`. |

Coordenação definida no disparo da Leva 1:

- Só o `banco` mexe em `package.json` nesta leva (`@electric-sql/pglite` e `test:sql`).
- Migrations: `202612171…` = `banco`, `202612172…` = `automacoes`.
- Harness de testes SQL: `supabase/tests/pglite.ts` com `createTestDb()` e `asUser()` (do `banco`).
- `import_app_data` e `data.importAppData` falham com a mesma mensagem quando a conta já tem dados.
- A RPC que confirma a importação do extrato fica para o `sync` (Leva 2).

## Publicação no n8n (17/12/2026)

`npm run n8n:publicar` criou os 4 workflows na instância, todos **desativados** e com a tag `focus-na-grana`:

| Workflow                               | id                 | Nós |
| -------------------------------------- | ------------------ | --- |
| Focus na Grana — Alertas de vencimento | `LtktziwUbiV5kSoQ` | 13  |
| Focus na Grana — Dicas do Fox por IA   | `J5EDdyONtNHpOyhu` | 10  |
| Focus na Grana — Importação de extrato | `1Lr27fz4hs3cOWnY` | 11  |
| Focus na Grana — Rentabilidade         | `63652mzXB9aYDCCb` | 8   |

Falta (manual, no n8n): mover para a pasta "Focus na Grana", criar as 4 credenciais com os nomes de
`docs/fase-2/agentes/automacoes.md`, selecioná-las nos nós e ativar uma automação por vez.

## Revisão de segurança da Leva 1

Um revisor independente (somente leitura, skill `security-audit`) provou em PGlite um achado **crítico**: o
`storage_path` de `import_jobs` aceitava `../` e `?`, e o N8N baixa o arquivo com a `service_role`. Um job malicioso
faria o N8N ler `/rest/v1/transactions` de todo mundo e devolver o resultado como linhas do "extrato" da pessoa.
Corrigido em `20261217500000_seguranca_revisao.sql` (formato fixo do caminho, só reserva arquivo existente) e no
workflow (segunda barreira antes do download), junto com: limite de 3 extratos na fila, transições de status
controladas, visitante sem privilégio em tabela nenhuma, tabelas escritas só pelo N8N sem grant de escrita, e
`profiles`/`notification_settings` fora do Realtime. Testes em `supabase/tests/seguranca.test.ts`.

Ficaram como pendência (baixo): vincular o chat do Telegram por código de uso único; apagar os arquivos do Storage ao
excluir a conta; sal aleatório nos ids da importação; `yield_updated_at` só para o N8N.
