# Agente `sync` — Realtime, importação dos dados do navegador e automações no front

Branch `feat/fase-2-sync` (a partir de `feat/fase-2`). Este documento explica o que foi feito, por quê, como testar e o que o orquestrador precisa ligar no merge.

## O que foi feito e por quê

1. **Realtime (Etapa 4)** — `src/services/api/realtime-channel.ts` exporta `subscribeToRealtimeChanges(onChange)`. Um canal por pessoa (`fng-sync-<userId>`) escuta `postgres_changes` das 20 tabelas e avisa o app, que refaz as consultas (o `QueryProvider` já ligava isso ao `subscribeToExternalChanges`). Detalhes: filtro `user_id=eq.<id>` (em `profiles`, `id`); eventos `DELETE` não aceitam filtro (só vem a chave primária), então há um vínculo `DELETE` extra sem filtro por tabela; debounce de 300 ms; reconexão com espera crescente (2, 5, 15, 30 s); ao reconectar, ao voltar online ou ao voltar à aba depois de 30 s, avisa para refazer as consultas; troca de sessão recria o canal; a função devolvida remove canal, timers e ouvintes (sem vazamento). Testado com cliente falso (`realtime-channel.test.ts`, 8 testes).
2. **Importar os dados deste navegador** — `src/services/local-data.ts` detecta dados que não são do seed no `localStorage["fng-data-v1"]` (ids que não batem com os ids determinísticos do seed). Só no modo `api`, o Fox oferece (`LocalImportOffer`, montado no `RootLayout`) enviar para a conta, com `useImportAppData`. Só envia com "Sim" explícito. `ConflictError` ("Sua conta já tem dados...") vira uma mensagem clara e nada é apagado. Depois do envio, oferece apagar a cópia local. Também há o botão em Configurações → Dados. No modo mock nada disso aparece.
3. **Automações no front (Etapa 7)**
   - Serviço `automations` em `Services` (`src/services/types.ts`): mock (`mock/automations.ts`, só guarda as configurações no `localStorage`; importar extrato avisa "disponível com conta") e API (`api/automations.ts`, cliente injetável, `toServiceError`).
   - Hooks em `src/services/queries/automations.ts`.
   - Configurações → "Alertas e automações" (`features/automations/AutomationsSection.tsx`): canais e-mail/Telegram (com `telegram_chat_id` e passo a passo), alertas de vencimento, antecedência, horário, dicas por IA, rentabilidade. Texto deixa claro que roda no servidor e que o app funciona sem elas.
   - Dicas do Fox por IA: `features/tips/FoxAiTips.tsx` (seção na tela Dicas, "Marcar como lida" grava `read_at`) e fala do Fox (`MascotEngine`). Não há IA no navegador, só leitura de `fox_messages`.
   - Importar extrato (`/importar-extrato`): envia o CSV/OFX ao bucket `extratos` em `<user_id>/<job_id>.<ext>` com `contentType`, cria o `import_jobs`, acompanha o status com polling leve de 3 s (enquanto `pending`/`processing`), tela de revisão das `import_rows` (categoria, desmarcar, descrição, conta, forma de pagamento, "inverter sinais") e confirmação pela RPC `confirm_import`.
4. **Migration `20261217400000_confirm_import.sql`** — `public.confirm_import(p_job_id, p_account_id, p_payment_method, p_invert_signs)`. `security invoker`, `search_path = ''`, trava o job (`for update`), só confirma `ready`, nunca duas vezes (`P0C01`), exige categoria nas linhas marcadas (`P0V01`), pula linhas já existentes (mesma conta, data, valor, sentido e descrição), cria os lançamentos pelo mesmo caminho de `create_transactions` (`private.create_one_transaction`) e marca o job `confirmed`. Devolve `{created, skipped, ignored}`.
5. **Suíte de contrato** — `src/services/contract/automations.contract.ts` (6 testes que valem no mock e no Supabase).

## Arquivos

- Banco: `supabase/migrations/20261217400000_confirm_import.sql`, `supabase/tests/confirm-import.test.ts` (11 testes PGlite: dois usuários/RLS, dupla confirmação, linhas desmarcadas, sem categoria, categoria do tipo errado, inverter sinais, duplicadas, conta, forma de pagamento, anônimo).
- Serviços: `src/types/automations.ts`, `src/services/automations-shared.ts`, `src/services/mock/automations.ts`, `src/services/api/automations.ts`, `src/services/api/realtime-channel.ts`, `src/services/local-data.ts`, `src/services/queries/automations.ts`, `src/services/api/errors.ts` (provisório, ver abaixo).
- Telas: `src/features/automations/*`, `src/features/import-local/*`, `src/features/tips/FoxAiTips.tsx`, ajustes em `SettingsPage`, `DataSection`, `TipsPage`, `WalletPage` (botão "Importar extrato" no modo api), `RootLayout`, `MascotEngine`, `routes.tsx`.

## Como testar

- `npm run typecheck`, `npm run lint`, `npm test`, `npm run test:sql`, `npm run build`.
- Só a migration: `npx vitest run --config supabase/tests/vitest.config.ts supabase/tests/confirm-import.test.ts`.
- Aplicar a migration no Supabase local sem resetar: `supabase migration up --local --include-all` (no WSL).
- No navegador, contra o Supabase local: `node scripts/with-env.mjs --local npx vite`, entrar com `bia@exemplo.test` / `teste1234`.
  - Configurações → "Alertas e automações": ligar alertas, salvar.
  - `/importar-extrato`: enviar um CSV fictício (`Data;Descrição;Valor` / `01/12/2026;Mercado;-45,90`). O N8N não roda localmente, então o job fica em "Na fila" até algo marcá-lo como `ready` (simulei com a service role local, inserindo `import_rows` e `status='ready'`).
  - Revisar, escolher categorias, importar. Dicas: inserir uma linha em `fox_messages` (`week` no formato `2026-W51`) e abrir `/dicas`.

## O que foi verificado no navegador

Rodei o app com o código do `api` (worktree) + o meu (cópia temporária fora do repositório) contra o Supabase local: login, Configurações → Alertas e automações (salvar), envio do CSV (job `pending` criado e arquivo no bucket), revisão simulada, escolha de categorias, confirmação (3 lançamentos criados) e dica do Fox por IA com "Marcar como lida". Os dados de teste foram apagados depois (o arquivo no Storage ficou).

## Ligação que o orquestrador faz no merge

1. `src/services/api/index.ts` (do `api`): importar `createApiAutomationsService` de `./automations` e acrescentar em `createApiServices`, depois de `data: createDataService(ctx)`: `automations: createApiAutomationsService(client),`.
2. Realtime: `src/services/api/realtime.ts` (do `api`, hoje um no-op) passa a ser só `export { subscribeToRealtimeChanges as subscribeToApiChanges } from './realtime-channel';`. Assim a linha `isApiMode ? subscribeToApiChanges : subscribeToMockChanges` de `src/services/index.ts` não muda.
3. `src/services/api/errors.ts`: manter a versão do `api` (a minha é um stub provisório com a mesma assinatura `toServiceError(error: unknown): Error`).
4. Contrato no Supabase: o `reset` do runner pode limpar `notification_settings`/`import_jobs`; meus testes toleram configuração antiga, mas `listImportJobs` espera `[]`.
5. Aplicar a migration `20261217400000_confirm_import.sql` no Supabase remoto quando for a hora.
6. `package.json` não foi alterado (nenhuma dependência nova).

(Os itens 1 e 2 foram aplicados e conferidos na cópia temporária: `tsc` limpo.)

## Pendências e limites conhecidos

- Não há "mesma categoria para a mesma descrição" em lote na revisão.
- `shortcut:` quem só editou registros do seed não é detectado como "dados do navegador" (o botão em Configurações continua funcionando).
- O Realtime também dispara nas próprias alterações (uma consulta a mais, com debounce). O vínculo `DELETE` sem filtro só vê chaves primárias, mas gera ruído.
- O Fox ignora a sugestão `mascot_state` das mensagens da IA.
- As instruções do Telegram são genéricas (@userinfobot).
- `delete_account` não apaga os arquivos do Storage (herdado do agente `automacoes`).
- Os campos de rentabilidade do investimento (`indexador`) são do agente `api`.
- Não testei o fluxo de importar os dados do navegador contra o Supabase local (só testes unitários da detecção e da mensagem de erro).
