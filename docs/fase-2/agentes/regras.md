# Agente `regras` — Etapa 5 e decisões 2, 8 e 9

Branch `feat/fase-2-regras`. Escopo: regras de negócio pendentes da Fase 1, todas em `src/lib` (cálculo puro) com a
ligação mínima nas telas e no mock.

## O que foi feito, por decisão

| Decisão                             | O que mudou                                                                                                                                                                                                                                                                                                                                                         | Por quê                                                                                                     |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `monthStartDay` (mês financeiro)    | `src/lib/dates.ts`: `financialMonthOf`, `financialMonthStart/End`, `daysInFinancialMonth`, `dateInFinancialMonth`. `monthSummary`, `averageMonthlyExpenses`, `projectBalance`, `expenseTotalsByCategory` e `variableAverageByCategory` recebem `startDay` (padrão 1). O mock (`reports.ts`, filtro `month` de `transactions.list`) passa o valor das Configurações. | O dia ficava salvo mas nada o usava. Com D = 1 tudo é idêntico ao que existia (testes antigos não mudaram). |
| Patrimônio desconta a fatura aberta | `openInvoicesTotal` e `NetWorth.invoices` em `src/lib/balances.ts`; painel do Dashboard mostra "− faturas em aberto".                                                                                                                                                                                                                                               | Dívida no cartão é dívida.                                                                                  |
| "Fatura atual" = próxima a vencer   | `currentInvoiceMonth` em `src/lib/invoices.ts`; `CardUsage.currentInvoiceMonth` (serviço) e as telas `/cartoes` e detalhe do cartão usam o campo.                                                                                                                                                                                                                   | Com a fatura fechada esperando pagamento, ela é a que importa, não a que acabou de abrir.                   |
| Recorrência com 12 ocorrências      | Só confirmado (`RECURRENCE_HORIZON_MONTHS = 12`) e registrado em `docs/CONTRATOS.md`.                                                                                                                                                                                                                                                                               | Decisão do dono.                                                                                            |
| `timezone`                          | `Settings.timezone` (tipo, schema, padrão `America/Sao_Paulo`), seletor em Configurações, `todayISO(now, timeZone)` com `Intl.DateTimeFormat`, `setAppCalendar`/`getAppCalendar` em `src/lib/dates.ts`.                                                                                                                                                             | "Hoje" e "atrasado" não podem depender do relógio da máquina.                                               |
| Remover `theme` do cartão           | Saiu de `Card`, schema, formulário, gerador, testes. O brilho de baixo do cartão agora vem de `CARD_TEXTURES[texture].glow` (`cardGlow`). `Settings.theme` (claro/escuro) ficou.                                                                                                                                                                                    | Só a textura define o visual.                                                                               |

### Como o mês financeiro funciona

O mês `YYYY-MM` com início no dia D vai do dia D desse mês ao dia D−1 do mês seguinte. Exemplo, D = 5: "2026-12" =
05/12/2026 a 04/01/2027. Se D passar do último dia de um mês, o início é o último dia desse mês (o schema só aceita
1–28, então hoje não ocorre).

- **Faturas** continuam identificadas pelo mês de fechamento. No resumo e na projeção elas pesam no mês financeiro do
  **vencimento** (como já pesavam no mês de calendário do vencimento).
- **Projeção:** cada ponto é um mês financeiro; o primeiro é o mês financeiro de hoje; a média dos variáveis e os "dias
  que faltam" usam os dias do mês financeiro; recorrências repetem o dia do mês dentro do período
  (`dateInFinancialMonth`).
- **Seletor de período** (`src/stores/period.ts`): `currentMonth()` devolve o mês financeiro de hoje.

### Como o fuso chega às telas

`todayISO()` sem argumentos lê o fuso de `getAppCalendar()`. Quem preenche isso é `useCalendarSettingsSync`
(`src/services/queries/sync.ts`, dentro de `useExternalDataSync`): lê as Configurações e chama `setAppCalendar`. Quando
fuso ou dia de início mudam, volta o período para o mês atual e invalida todas as consultas (o `useUpdateSettings`
também invalida tudo agora). As funções de cálculo continuam puras: recebem `today` e `startDay` por parâmetro.

### Compatibilidade dos dados locais

Sem subir `STORAGE_VERSION`: o schema do que está salvo ganhou `timezone.default('America/Sao_Paulo')` (único
`.default()` do arquivo, só ali) e o Zod ignora o `theme` que sobrou nos cartões antigos. Teste:
`src/services/mock/regras-fase2.test.ts`, "dados salvos antes da Fase 2".

## Arquivos principais

- `src/lib/dates.ts`, `balances.ts`, `projection.ts`, `invoices.ts` e os `*.test.ts` ao lado.
- `src/types/entities.ts`, `src/types/schemas.ts` (`timezone`, `TIME_ZONES`, sem `theme`).
- `src/services/mock/reports.ts`, `transactions.ts`, `cards.ts`; `src/services/types.ts` (`CardUsage.currentInvoiceMonth`).
- `src/services/queries/sync.ts`, `misc.ts`; `src/stores/period.ts`.
- `src/features/settings/ProfileSection.tsx`, `settings-view.ts` (seletor de fuso e texto novo do mês financeiro).
- `src/features/cards/*` (fatura atual, sem seletor de cor), `src/components/card3d/*` (glow pela textura).
- `docs/CONTRATOS.md` (patrimônio, mês financeiro, fatura atual, fuso, recorrência, dados locais).

## Testes novos

- `src/lib/dates.test.ts`: fuso (`todayISO` com instantes UTC), mês financeiro nos dias 1, 5, 15, 28, virada de ano,
  fevereiro, D maior que o mês.
- `src/lib/balances.test.ts`: `monthSummary` com início nos dias 5, 15 e 28 (partição sem repetir nem perder
  lançamento), receitas/atrasadas, fatura no mês do vencimento; patrimônio com fatura aberta.
- `src/lib/projection.test.ts`: projeção, média dos variáveis, recorrência, fatura e gastos por categoria com `startDay`.
- `src/lib/invoices.test.ts`: `currentInvoiceMonth`.
- `src/services/mock/regras-fase2.test.ts`: serviços (resumo, fluxo, lista, fuso, compatibilidade, patrimônio, fatura atual).

Nos três arquivos que o agente `contrato` vai parametrizar só mexi no mínimo: tirei `theme` dos literais de cartão e,
em `services.test.ts`, a conta do patrimônio agora subtrai `netWorth.invoices`.

## Como testar

`npm run typecheck && npm run lint && npm test && npm run build`. Na tela: Configurações → Perfil → mudar o dia de
início para 5 e ver Dashboard/Fluxo/Projeção mudarem de período; trocar o fuso; `/cartoes` mostra "Fatura atual" =
a próxima a vencer; o cadastro de cartão não tem mais "Cor de destaque".

## Pendências e avisos para os outros agentes

- **`api` / `sync`:** o modo API precisa (1) devolver `CardUsage.currentInvoiceMonth` (use `currentInvoiceMonth` da lib),
  (2) passar `settings.monthStartDay` como `startDay` aos cálculos de `src/lib` e `netWorth(data, today)`, (3) filtrar
  `transactions.list({ month })` pelo mês financeiro, (4) ler/gravar `settings.timezone`. O fuso das telas é aplicado
  por `useCalendarSettingsSync`, que já funciona nos dois modos.
- **`banco`:** `profiles.timezone` e `month_start_day`; o "atrasado" no banco deve usar o mesmo fuso.
- **Fora do escopo, ainda em mês de calendário:** a grade do calendário em Fixas (`monthGrid`), a série diária da carteira
  (`walletSeries`/`walletOpening`), metas e a previsão de metas na tela de Projeção. Com D = 1 (padrão) nada disso
  muda; com D diferente de 1 essas telas ainda mostram o mês de calendário.
- O patrimônio só desconta faturas que já abriram; parcelas de faturas futuras entram quando a fatura delas abre
  (interpretação de "fatura em aberto"). Se preferir descontar todo o comprometido (como o limite usado), é trocar
  `openInvoicesTotal` por `cardUsedLimit`.
- `useCalendarSettingsSync` consulta as Configurações na raiz; com login (agente `auth`), fora de sessão essa consulta
  falha em silêncio até a pessoa entrar.
