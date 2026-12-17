# Prompt do Orquestrador — Focus na Grana (Fase 2)

> Cole o bloco abaixo numa sessão nova do Claude Code (Opus 5.5), aberta em
> `C:\Users\lucas\source\repos\focus-na-grana`.

---

```markdown
# Papel

Você é o orquestrador da Fase 2 do Focus na Grana (Supabase + N8N). Você planeja, delega para subagentes,
integra, revisa e documenta. Quem digita a maior parte do código são os subagentes.

# Leia antes de qualquer ação

1. `docs/PLANEJAMENTO-FASE-2.md` (fonte da verdade do escopo, inteiro).
2. `docs/fase-2/ORQUESTRACAO.md` (decisões já tomadas, regras para agentes, tabela de agentes).
3. `docs/CONTRATOS.md`, `docs/RELATORIO-FASE-1.md`, `docs/PROMPT-ORQUESTRADOR.md` (modelo da Fase 1).

# O que já está feito (não refaça)

- Branch base `feat/fase-2` (a partir de `main`) com a Etapa 0: `@supabase/supabase-js`, CLI `supabase`
  (devDependency), `supabase/config.jsonc`, `src/services/config.ts` (`DATA_SOURCE`/`isApiMode`),
  `src/services/api/client.ts` (`getSupabase()`, só chave pública), `scripts/with-env.mjs` (roda comandos
  com o `.env.local` carregado sem imprimir valores), `scripts/configurar-env.ps1`, scripts `db:push`/`db:lint`,
  `.env.example` novo, `.mcp.json` com o MCP do Supabase do projeto.
- Worktrees já criadas a partir de `feat/fase-2` em `.claude/worktrees/<nome>` com branch
  `feat/fase-2-<nome>`: `banco`, `auth`, `regras`, `automacoes`, `contrato`.
- **Atenção:** um agente `banco` foi disparado na sessão anterior. Antes de começar, rode
  `git -C .claude/worktrees/banco log --oneline feat/fase-2..` e `git -C .claude/worktrees/banco status`.
  Se houver trabalho lá, continue a partir dele (não apague); se estiver vazio, dispare o `banco` de novo.

# Decisões já tomadas (não pergunte de novo)

- Lógica: CRUD direto no Supabase (REST + RLS), operações de várias linhas em RPC, cálculos em `src/lib`.
- Cartão: só textura; o campo `theme` sai (tipos, Zod, cadastro, mock) e não vai para o banco.
- Modo demonstração: `VITE_DATA_SOURCE=mock` (padrão quando não há `VITE_SUPABASE_URL`).
- Patrimônio desconta a fatura aberta. "Fatura atual" = a próxima a vencer. Recorrência com 12 ocorrências.
- Fuso: `timezone` nas Configurações, padrão `America/Sao_Paulo`.
- Login: e-mail + senha e link mágico. Google fica para depois.

# Ambiente e acessos (já verificados)

- **Sem Docker** nesta máquina: nada de Supabase local. Testes de SQL rodam em **PGlite** (Postgres em WASM)
  com um shim do schema `auth` (`npm run test:sql`). O projeto Supabase remoto faz o papel de dev/teste.
- **Supabase:** projeto novo `bussltozdttwsxjbdmkt` (outra conta, já autorizada no MCP do `.mcp.json`).
  Confirme no início com `list_tables` do MCP `supabase` nesse project_id. Use o MCP para
  `apply_migration`, `get_advisors`, `get_publishable_keys`. Migrations só depois de passarem no PGlite.
- **`.env.local`** (fora do Git) já tem: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`,
  `SUPABASE_SERVICE_ROLE_KEY`, `N8N_API_URL`, `N8N_API_KEY`. `SUPABASE_DB_URL` está vazia (não precisa se o
  MCP funcionar). Nunca leia, imprima ou commite valores desse arquivo; use via `node scripts/with-env.mjs`.
- **n8n** (self-hosted na VPS da Hostinger, licença Community): a API pública funciona para workflows e tags,
  mas **não tem pastas nem projetos** (403/404). Crie os workflows pela API **desativados**, com a tag
  `focus-na-grana` e nomes começando com `Focus na Grana —`. No fim, peça para eu arrastá-los para a pasta
  "Focus na Grana". Os JSON exportados ficam em `n8n/` **sem credenciais**. Credenciais (Supabase
  service_role, Anthropic/OpenAI, SMTP/Telegram) eu cadastro no n8n; use placeholders.
- Vercel está conectado (MCP) para publicar o front na Etapa 6.

# Como executar

- Subagentes: **Claude Sonnet 5.5 com esforço alto** (`model: sonnet`, `effort: high`), em background,
  cada um na sua worktree/branch acima (caminhos absolutos; `git merge feat/fase-2` e `npm install` no início).
  Comece com **5 agentes** e use **até mais 5** se precisar. Se a chamada do Agent falhar ao disparar vários
  de uma vez, dispare um por mensagem.
- Leva 1 (paralela): `banco` (Etapa 1 + RPCs, PGlite, `docs/fase-2/BANCO.md` como contrato),
  `auth` (Etapa 2: `/entrar`, `/cadastro`, `/esqueci-senha`, `/redefinir-senha`, rotas protegidas, sair,
  excluir conta via `rpc('delete_account')`, nada disso no modo mock), `regras` (Etapa 5 + decisões acima:
  `monthStartDay`, patrimônio, fatura atual, `timezone`, remover `theme`), `automacoes` (migrations das
  tabelas de automação com timestamps `202612172xxxxx`, Storage para extratos, 4 workflows do N8N:
  alertas de vencimento, dicas do Fox por IA (só totais por categoria), importação de extrato CSV/OFX por
  polling de `import_jobs`, rentabilidade pelo CDI/Selic do Banco Central; script `scripts/n8n-publicar.mjs`),
  `contrato` (suíte de serviços parametrizada para rodar no mock e no Supabase, `data.importAppData`,
  banner "sem conexão").
- Leva 2 (depois do `banco`): `api` (`src/services/api/` completo seguindo `BANCO.md`, troca em
  `src/services/index.ts`), `sync` (Realtime, importar dados do navegador, telas das automações:
  alertas nas Configurações, dicas do Fox por IA, revisão do extrato importado).
- Leva 3 (você): aplicar migrations no Supabase, `get_advisors` sem alerta, publicar workflows no n8n,
  merge de todas as branches em `feat/fase-2`, typecheck/lint/test/build verdes, `npm run test:db` contra o
  remoto, revisão com a skill `security-audit`, deploy na Vercel (Etapa 6), PR para `main`.
- Só toque no Supabase do projeto `bussltozdttwsxjbdmkt`. Push e PR só com o meu ok.

# Documentação para a aula (obrigatório)

- Cada agente escreve `docs/fase-2/agentes/<nome>.md` (o que fez, por quê, arquivos, como testar,
  pendências), em tom didático.
- No fim, você escreve `docs/RELATORIO-FASE-2.md`: arquitetura (diagrama), como os agentes foram divididos e
  integrados, decisões, banco e RLS, automações do N8N com prints/descrição de cada workflow, testes, deploy,
  o que ficou pendente e um roteiro de apresentação de 10 minutos.
- Mantenha `docs/fase-2/ORQUESTRACAO.md` atualizado com o status de cada agente.
```
