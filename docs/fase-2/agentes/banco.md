# Agente `banco`: do mock para um banco de verdade

Material de aula. Conta o que foi feito no banco da Fase 2, por que cada decisão foi tomada, como testar e o que ficou
pendente. O contrato para quem escreve `src/services/api/` está em `docs/fase-2/BANCO.md`.

## O problema

Na Fase 1 os dados viviam no navegador (um mock em `localStorage`). Na Fase 2 viram um Postgres no Supabase, com login.
O desafio não é "criar tabelas": é **mover as regras que o mock aplicava em TypeScript para um lugar onde ninguém
consegue burlar**, porque agora o navegador é território hostil: qualquer pessoa pode abrir o console e chamar a API
direto.

## Quatro camadas de defesa (da mais forte para a mais fraca)

1. **Row Level Security (RLS)**: toda tabela tem `user_id` e uma política `user_id = (select auth.uid())`. Sem isso, a
   chave pública do app daria acesso aos dados de todo mundo. É o que o banco faz _antes_ de qualquer outra regra.
2. **Restrições (`CHECK`, `FOREIGN KEY`, `UNIQUE`)**: valor positivo, `last4` com 4 dígitos, crédito sempre com cartão e
   fatura, fatura paga uma vez só. Valem para qualquer caminho de escrita, até para o `INSERT` direto pelo REST.
3. **Triggers**: regras que dependem do estado de outras linhas e que precisam valer em qualquer caminho: não mexer em
   compra de fatura já paga, manter `installments_paid` da dívida, não trocar o tipo de uma categoria já usada.
4. **RPCs (funções)**: operações de várias linhas, que precisam ser atômicas: parcelar uma compra (N linhas), pagar uma
   fatura (marca as compras e grava o pagamento), importar o JSON da Fase 1. Uma transação, tudo ou nada.

O que **não** foi para o banco: cálculos (fatura, saldo, projeção). Continuam em `src/lib`, testados, e rodam sobre um
retrato dos dados. Mover isso duplicaria regra sem ganho.

## Decisões que valem uma discussão

- **Dinheiro em centavos (`bigint`)**, datas em `date`, mês de fatura em `text` `YYYY-MM` com `CHECK`. Nunca `float`.
- **Chave estrangeira composta `(user_id, x_id)`**: uma `FK` simples `category_id -> categories(id)` deixaria a pessoa B
  apontar para a categoria da pessoa A (a RLS esconde a linha, mas a `FK` é checada sem RLS). Com a composta, o banco
  recusa. Teste: `rls.test.ts`, "B não consegue referenciar ids de A".
- **`security invoker` nas RPCs**: a função roda com os poderes de quem chama, então a RLS continua valendo dentro dela.
  Só `delete_account()` é `security definer` (precisa apagar em `auth.users`); por isso a primeira linha confere
  `auth.uid()` e ela só apaga a conta de quem chama.
- **`set search_path = ''` e nomes qualificados**: impede que alguém crie um objeto com nome parecido e "sequestre" a
  função. Funções internas ficam no schema `private`, que a API não expõe.
- **`execute` revogado de `public` e `anon`**: no Postgres toda função nasce executável por todos. Um laço na migration
  final garante o contrário para tudo que existe (e há um teste que varre `pg_proc` para provar).
- **`overdue` não é gravado**: "atrasado" é uma pergunta sobre _hoje_; gravar vira dado velho amanhã. Calcula-se na leitura.
- **Erros com código próprio**: `P0V01` (validação, com `hint` = campo), `P0C01` (conflito), `P0N01` (não encontrado).
  O serviço traduz para `ValidationError`/`ConflictError`/`NotFoundError` sem adivinhar texto. Mensagens iguais às do
  mock (a UI não muda).
- **`FK` com `no action` em vez de `restrict` onde protege linhas**: ao apagar a conta (`delete from auth.users`) tudo
  cai em cascata de uma vez; com `restrict` a cascata brigaria com ela mesma. O código do erro continua `23503`.
- **Importação (`import_app_data`) regera os ids**: o seed do mock usa ids fixos; `id` é chave primária global; duas
  pessoas importando o mesmo arquivo colidiriam. O id novo é `md5(user_id || ':' || id_antigo)` (estável: referências
  continuam batendo). Só numa conta vazia, e tudo numa transação.
- **Tags** viraram tabela de junção (`transaction_tags`), para que a `FK` composta proteja também essa ligação.

## Como as RPCs de parcelas calculam a fatura

Mesma regra de `src/lib/invoices.ts`: compra _antes_ do dia de fechamento cai na fatura do mês; no dia do fechamento ou
depois, na do mês seguinte; a parcela _n_ vai para a fatura base + (_n_ − 1) meses. O histórico de fechamento/vencimento
fica em `card_rules`. Os centavos que sobram na divisão vão na 1ª parcela (`splitInstallments`).

## Testes: Postgres de verdade, sem Docker

`@electric-sql/pglite` é o Postgres compilado para WebAssembly. O harness (`supabase/tests/pglite.ts`) monta um
"Supabase de mentira" (schema `auth`, papéis `anon`/`authenticated`/`service_role`, publicação do Realtime), aplica **todas
as migrations em ordem** e entrega `asUser(db, id, fn)`, que troca para o papel `authenticated` com o JWT da pessoa. Assim
a RLS roda de verdade nos testes.

| Arquivo                      | O que prova                                                                                                                                          |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `rls.test.ts`                | Duas contas: B não lê, altera, apaga nem referencia nada de A, em todas as 16 tabelas e em todas as RPCs; visitante não chama nada; `delete_account` |
| `constraints.test.ts`        | Valor negativo, crédito sem cartão, `last4` de 5 dígitos, mês inválido, nomes únicos, parcelas, fuso                                                 |
| `rpc-transactions.test.ts`   | Parcelas, faturas, atomicidade do `createMany`, regras e mensagens do mock, fatura paga travada                                                      |
| `rpc-cards-accounts.test.ts` | Pagar fatura (e duas vezes), histórico de regras do cartão, transferência, ajuste de saldo                                                           |
| `rpc-debts-goals.test.ts`    | Dívidas (parcelas, contador por trigger, recorrente), metas (aporte, status, prioridade, vínculo), categorias                                        |
| `import.test.ts`             | Importa o `generateMockData()` real da Fase 1: contagens, somas, faturas, idempotência, conflito, tudo-ou-nada                                       |
| `migrations.test.ts`         | Migrations aplicam do zero; cadastro cria perfil e catálogos; Realtime; permissões; `seed.sql`                                                       |

Rodar: `npm run test:sql` (cerca de 6 s). `npm test` continua só com os testes de `src/`. Os dois são independentes de
propósito: o primeiro não depende do banco, e os de SQL só importam em quem mexe nas migrations.

## O que foi desviado do plano, e por quê

- Criei RPCs que o plano não listava: `update_transaction`, `mark_transaction_paid/pending`, `create_debt`,
  `update_debt`, `remove_debt`, `pay_debt_installment`, `create_goal`, `update_goal`. O mock tem essas operações com
  regras (fatura paga, vínculo de dívida, prioridade) que não cabem num `UPDATE` simples.
- Novo código de erro `P0N01` (não encontrado), para o serviço não precisar interpretar `PGRST116` nas RPCs.
- `import_app_data` considera "conta com dados" também dívidas, investimentos, metas e transferências (o pedido citava
  contas, cartões e lançamentos): importar por cima delas colidiria.
- Triggers para regras que valem também no REST (fatura paga, contador de parcelas, tipo da categoria, investimento
  que sustenta meta): sem eles um cliente poderia contornar a RPC.

## Pendências e riscos

- **Nada foi aplicado no Supabase remoto.** Falta o orquestrador rodar `npm run db:push` e `npm run db:lint`. O PGlite
  roda o Postgres mais novo que o do Supabase e não tem o Auth/Realtime reais: o que está provado é o SQL, não a
  integração (GoTrue, publicação, `max_rows`).
- `seed.sql` usa `extensions.crypt` para a senha dos dois logins de teste; só foi exercitado no PGlite, não no
  `supabase db reset` local.
- Consultas de leitura com muitas linhas (`transactions`) precisam de paginação (limite de 1.000 por consulta).
- `transaction_tags`: quem adivinhar o par (id da transação, id da tag) de outra pessoa recebe `23505` em vez de
  "não encontrado". Exige adivinhar dois uuids; aceito.
- Índices foram criados para as `FK` e políticas; não houve medição com volume. Revisar com `EXPLAIN` se o app crescer.
