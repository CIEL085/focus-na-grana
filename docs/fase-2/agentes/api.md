# Agente `api`: o app conversando com o banco

Material de aula. Conta como o app passou a gravar e ler no Supabase sem mudar uma linha das telas, por que cada
decisão foi tomada, como testar e o que ficou pendente. O contrato do banco está em `docs/fase-2/BANCO.md`.

## O problema

As telas só conhecem a interface `Services` (`src/services/types.ts`). Na Fase 1 quem a cumpria era um mock no
`localStorage`. A tarefa foi escrever uma **segunda implementação**, falando com o Supabase, que se comporta _igual_:
mesmos resultados, mesmos erros, mesmas mensagens em pt-BR. Se ela for igual, a troca é uma linha.

## Como a prova de "igual" funciona

Existe uma suíte de contrato (`src/services/contract`), escrita uma vez e rodada contra as duas implementações:

- `npm test` roda no mock (101 testes de contrato + o resto do app).
- `npm run test:db` roda no Supabase local, com pessoas de teste criadas na hora (`createTestUsers`), RLS ligada de verdade.

Os dois ficaram verdes. Quando um teste falhou só no Supabase, a correção foi na implementação (ou no banco), nunca no teste.

## O que foi feito

| Peça                                       | O que é                                                                                                                                        |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/services/api/index.ts`                | `createApiServices({ client, today })`: monta os 12 serviços. `today` é injetável (os testes fixam o dia em 2026-12-10).                       |
| `mappers.ts`                               | linha do banco (snake_case) ⇄ entidade do app (camelCase). Coluna nula vira campo ausente.                                                     |
| `errors.ts` (`toServiceError`)             | traduz o erro do Postgres para `ValidationError`/`ConflictError`/`NotFoundError`/`PersistenceError`. É importado pelo agente `sync`.           |
| `snapshot.ts` (`loadSnapshot`)             | lê as tabelas em paralelo, **paginando** acima de 1.000 linhas (limite do PostgREST), e devolve um `AppData`.                                  |
| `accounts.ts`, `cards.ts`, ... `simple.ts` | um arquivo por serviço. Gravação simples = REST; várias linhas = RPC.                                                                          |
| `realtime.ts`                              | `subscribeToApiChanges`: **no-op documentado**. O Realtime de verdade é do agente `sync`; quem integra troca a ligação em `services/index.ts`. |
| `src/services/index.ts`                    | escolhe API ou mock por `isApiMode`. No modo mock o cliente do Supabase nem é criado (o app abre sem `.env.local`).                            |
| `src/services/shared/compute.ts`           | cálculos puros (fatura, uso do limite, progresso de metas, relatórios) com "hoje" como parâmetro. **O mock e a API usam o mesmo código.**      |

### Leituras: retrato + `src/lib`

Fatura, saldo, projeção e progresso de meta já existiam testados em `src/lib`. Reescrevê-los em SQL duplicaria regra e
abriria espaço para divergência. Então os relatórios leem um retrato dos dados (`loadSnapshot`) e chamam a mesma `src/lib`.
Para isso os cálculos que viviam dentro do mock foram movidos para `shared/compute.ts` (refator coberto pelos 676 testes
que já existiam). Leituras iguais e simultâneas dividem a mesma consulta; qualquer gravação zera esse cache.

`settings.monthStartDay` e `timezone` entram nas contas (`netWorth(data, today)`, `transactions.list({ month })` filtra pelo
mês financeiro, `cards.listWithUsage` devolve `currentInvoiceMonth`).

### Gravações: o que vai para onde

- Tabelas simples (contas, categorias, tags, investimentos, cartões na criação): REST direto; a RLS garante que só a própria
  pessoa mexe.
- Várias linhas ou regra que precisa ser atômica (lançamentos parcelados, pagar fatura, transferir, dívidas, aportes de
  meta, importar): RPC, tudo ou nada.
- O status padrão de um lançamento ("pago se for débito de hoje com conta") é decidido no serviço, com o "hoje" do app, e
  vai explícito para o banco. Assim o banco não depende da data do servidor.

## Decisões que valem uma discussão

1. **"Hoje" injetável também no banco.** Algumas RPCs decidiam por `current_date` (data da fatura, vencimento de dívida,
   transferência no futuro). Sem isso o teste do contrato, que vive em 2026-12-10, falharia ao rodar em outro dia. Migration
   `20261217300000_hoje_injetavel.sql`: cada RPC ganhou um último parâmetro `p_today date default null` e usa
   `coalesce(p_today, private.user_today())`. **Não é fronteira de segurança**: quem chama pode mentir a data, e isso só
   afeta os dados dele. Teste: `supabase/tests/hoje-injetavel.test.ts` (PGlite).
2. **Importação regenera os ids.** `import_app_data` troca todo id por `md5(user_id:id)::uuid`, porque `id` é chave primária
   global e o seed do mock tem ids fixos (a segunda pessoa a importar bateria na primeira). Já a suíte de contrato cita os ids do
   seed nos testes (`ACC.checking`, `CARD.nuvem`...). Em vez de enfraquecer a produção, o **teste** traduz: `withSeedIds`
   (`test-support.ts`) envolve os serviços e converte, na entrada, id do seed → id do banco e, na saída, o inverso (inclusive
   chaves de objeto como `cortePorCategoria`). `importAppData` fica sem tradução, porque é o próprio banco que troca.
3. **Erro 500 não é "sem conexão".** O PostgREST responde 500 para as nossas exceções customizadas (`P0V01`, `P0C01`,
   `P0N01`). Primeiro o erro é traduzido pelo código; só se for desconhecido e o status for 0 ou 5xx vira "Sem conexão".
   Foi o bug que derrubou 96 dos 101 testes na primeira rodada.
4. **ids que não são uuid.** O Postgres recusa texto que não é uuid (`22P02`). Para quem chama, um id assim é só "não
   encontrado", então o serviço checa `isUuid` antes de ir ao banco (e `22P02` também vira `NotFoundError`).
5. **Ordem do `exportAll`.** O contrato espera a ordem de inserção. Sem coluna de sequência, a leitura ordena lançamentos por
   `date, created_at, installment_n, id` (para as parcelas de uma mesma compra saírem em ordem).

## Indexador de rentabilidade

`Investment.yieldIndex` (`'cdi' | 'selic'`) e `yieldRate` (percentual, ex.: 110,5 = 110,5% do CDI): opcionais e sempre
juntos (o banco tem a restrição `investments_yield_rate_needed`; o mock e o Zod dão a mesma mensagem). No formulário:
"Rende junto com" e, escolhido o indexador, "Rende quanto do CDI?" com um aviso de que a atualização automática depende da
automação do N8N estar ligada. Na edição, `null` apaga os dois.

## Como testar

```bash
npm test                 # mock + contrato + testes de unidade (inclui src/services/api/api.test.ts)
npm run test:sql         # migrations no PGlite (inclui hoje-injetavel)
npm run db:start:local   # Supabase local (Docker no WSL)
npm run test:db          # a mesma suíte de contrato contra o Supabase local
node scripts/with-env.mjs --local npx vite   # app em modo API, login com alex@exemplo.test
```

Atenção: o Supabase local pode ser dividido entre agentes. Não use `db:reset:local`; aplique só as migrations novas com
`supabase migration up --local --include-all`. Se o Docker do WSL "morrer" a cada comando (o WSL desliga quando fica sem
sessão), deixe um `wsl -d Ubuntu -e sleep 7200` rodando em segundo plano.

## Conferido na tela (modo API, Supabase local)

Cadastro de uma conta nova (o e-mail de confirmação chegou na Mailpit, o link entrou direto no app com Dashboard zerado),
login com `alex@exemplo.test` (Dashboard com o seed), compra parcelada em 3x no crédito (a fatura de dezembro/2026 subiu
R$ 300 e janeiro e fevereiro de 2027 ganharam as outras parcelas; o limite usado subiu R$ 900) e o formulário de
investimento com o indexador.

## Pendências e atalhos (`shortcut:`)

- **Leitura lê tudo.** Relatórios e faturas carregam o retrato inteiro a cada chamada (com cache de consultas simultâneas).
  Serve para alguns milhares de lançamentos por pessoa; depois disso, filtrar por período no servidor e agregar em SQL.
- **`import_app_data` não importa o indexador** (`yieldIndex`/`yieldRate`): a RPC é anterior a esse campo. Quem importa o
  JSON antigo não perde nada, porque o JSON antigo não tem o campo. Para importar também, nova migration.
- **Realtime ainda não está ligado**: `subscribeToApiChanges` é um no-op até o agente `sync` entregar o canal.
- **Ordem entre lançamentos da mesma data e mesma gravação** (`createMany` sem parcelas) é por `id`, não por inserção.
- A lista de tabelas de `wipeUserData` (só dos testes) foi conferida com as migrations, inclusive `import_jobs`/`import_rows`.
