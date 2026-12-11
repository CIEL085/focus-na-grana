# Contratos técnicos (valem para todos os agentes)

Complementa o `docs/PLANEJAMENTO.md`. Se algo aqui conflitar com o planejamento, o planejamento vence.

## Dados

- **Dinheiro:** sempre **inteiro em centavos** (`number`, ex.: R$ 12,34 = `1234`). Nunca float de reais.
  Os campos mantêm os nomes da §7.4 (`amount`, `limit`, `initialBalance`...), todos em centavos.
  Formatação só por `src/lib` (`formatBRL`), com `Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })`.
- **Datas:** strings ISO `YYYY-MM-DD`; mês de referência `YYYY-MM`. Formatação pt-BR por `src/lib` (date-fns `ptBR`).
- **IDs:** `string` (`crypto.randomUUID()`).
- **Período global:** `{ month: 'YYYY-MM' }`, guardado no store `src/stores/period.ts`.
- **Componentes nunca importam `src/mocks`** (o ESLint bloqueia). Dados só por `src/services` (hooks do TanStack Query).
- **Cartões:** só `last4`. Nunca número completo, CVV ou validade, nem em mock.
- **Mocks 100% fictícios:** nomes, bancos e valores inventados (repositório público).

## Regras de negócio

| Regra                            | Decisão                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fatura do cartão                 | A fatura é identificada pelo mês do fechamento (`YYYY-MM`). Compra com dia **anterior** ao `closingDay` entra na fatura que fecha naquele mês; compra **no dia do fechamento ou depois** entra na do mês seguinte (padrão de mercado; **a confirmar com o dono do projeto**).                                                                                                                                                                     |
| Vencimento                       | `dueDay` do mês do fechamento se `dueDay > closingDay`; senão, do mês seguinte.                                                                                                                                                                                                                                                                                                                                                                   |
| Parcelado no crédito             | Uma `Transaction` por parcela, mesmo `purchaseId`, `installment { n, total }`, mesma `date` da compra. A parcela `n` cai na fatura base + (n − 1) meses. Centavos que sobram da divisão vão na 1ª parcela.                                                                                                                                                                                                                                        |
| Total da fatura                  | Soma das parcelas/compras atribuídas àquele mês de fechamento.                                                                                                                                                                                                                                                                                                                                                                                    |
| Saldo da conta                   | `initialBalance` + entradas pagas na conta + transferências recebidas + ajustes − saídas pagas pela conta (débito, pix, dinheiro, pagamento de fatura, transferências enviadas). Compra no crédito **não** sai da conta; sai quando a fatura é paga.                                                                                                                                                                                              |
| Carteira                         | Soma dos saldos das contas com `includeInWallet` e não arquivadas.                                                                                                                                                                                                                                                                                                                                                                                |
| Sobra prevista                   | carteira − despesas **a pagar** do mês (fixas + variáveis fora do crédito + faturas que vencem no mês). Verde se ≥ 10% das despesas do mês; amarelo se entre 0 e 10%; vermelho se negativa.                                                                                                                                                                                                                                                       |
| Patrimônio                       | carteira + valor atual dos investimentos − saldo devedor das dívidas.                                                                                                                                                                                                                                                                                                                                                                             |
| Ritmo da meta                    | `guarde por mês = ceil((alvo − atual) / meses restantes)`, `meses restantes = max(1, meses de calendário entre o mês atual e o mês do prazo)`.                                                                                                                                                                                                                                                                                                    |
| Status da meta                   | concluída se atual ≥ alvo; senão compara com a reta que vai de `initialAmount` (em `createdAt`) até o alvo (em `deadline`; nas vinculadas, `initialAmount` é o valor do vínculo no dia da criação): atrasada se < 95% do esperado, adiantada se > 105%, senão no ritmo.                                                                                                                                                                           |
| Meta vinculada                   | `linkedInvestments`: atual = soma do `currentAmount` dos investimentos vinculados. `linkedDebt`: alvo = `installmentsTotal × installmentAmount`, atual = `installmentsPaid × installmentAmount`.                                                                                                                                                                                                                                                  |
| Fatura do crédito                | O mês da fatura é calculado na criação e gravado em `Transaction.invoiceMonth`. Mudar o dia de fechamento ou de vencimento do cartão vale a partir do próximo ciclo (ou da fatura aberta, se o novo fechamento ainda não passou): o cartão guarda o histórico em `Card.rules` e cada fatura usa a regra do seu mês. Faturas fechadas mantêm fechamento, vencimento e status; faturas pagas nunca mudam. Ciclo sem lançamentos tem status `empty`. |
| Período global                   | Mês `YYYY-MM` entre `1900-01` e `9999-12`.                                                                                                                                                                                                                                                                                                                                                                                                        |
| Dados locais (mock)              | `localStorage["fng-data-v1"]` com `version` e migração ao subir a versão. Estado inválido é copiado para `fng-data-v1-corrompido` antes de gerar o seed. Dados de versão mais nova nunca são sobrescritos.                                                                                                                                                                                                                                        |
| Mês financeiro (`monthStartDay`) | A Fase 1 usa o mês de calendário. O dia de início fica salvo nas Configurações; aplicar nos cálculos fica para a Fase 2.                                                                                                                                                                                                                                                                                                                          |

## Interface

- **Tema:** `<html data-theme="dark|light">`. Preferência em `localStorage["fng-theme"]` = `dark | light | system`
  (padrão `system`). O script do `index.html` aplica antes da pintura; o `ThemeProvider` mantém ao vivo.
- **Cores:** só tokens (`src/styles/tokens.css`) via classes do Tailwind: `bg-canvas` (fundo da página; não existe
  `bg-base`, porque `text-base` é tamanho de fonte e o merge de classes descartaria a cor), `bg-surface`, `bg-elevated`,
  `border-border`, `text-primary`, `text-muted`, `bg-brand-500`, `text-brand-text`, `text-on-brand`, `text-success`,
  `text-warning`, `text-danger`, `text-info`, `shadow-card`, `shadow-elevated`, `shadow-glow`, `rounded-card`,
  `rounded-input`, `rounded-chip`, `font-display`, `tabular`. **Proibido hex/rgb fixo em componente.**
- **Exceções documentadas (arte, não interface):** as cores da arte do cartão (texturas, chip, tarja, tinta sobre a
  textura, brilho do tema do cartão) ficam só em `src/components/card3d/card-textures.ts`; a tinta legível sobre
  uma cor escolhida pelo usuário (`readableInk`, preto ou branco puro) fica em `src/features/customize/color.ts`;
  cores de categoria, meta e conta são **dado** do usuário. Nenhuma dessas é cor de UI e todas garantem AA.
- **Texto de status:** em texto (badge, toast, valores) use `text-success-text`, `text-warning-text`, `text-danger-text`,
  `text-info-text` (AA nos dois temas, inclusive sobre fundo tingido 12%). `bg-success` etc. só para fundos, pontos e barras.
- **Bordas de controles** (checkbox, switch, input): `border-border-control` (≥ 3:1). Camada de modal: `bg-scrim`.
- **Texto sobre laranja:** `text-on-brand` (`#0A0A0A`). Branco sobre laranja só em texto grande (≥ 24px ou ≥ 19px bold).
- **Motion:** 150–400ms, springs, stagger 40ms. Animação reduzida é efetiva quando o sistema pede
  (`prefers-reduced-motion`) **ou** o app está em "reduzida" (`src/stores/ui-preferences.ts`); o app grava
  `<html data-motion="reduce">` e o CSS usa a variante `reduce-motion:`. A preferência "normal" nunca anula a do sistema.
- **Componentes base:** `src/components/ui/` (padrão shadcn/ui escrito à mão com `radix-ui`, `class-variance-authority`,
  `clsx`, `tailwind-merge`; helper `cn` em `src/components/ui/cn.ts`).

## Quem edita o quê

| Área                                                                                                                                       | Dono                                                                       |
| ------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------- |
| `package.json`, `package-lock.json`, `vite.config.ts`, `tsconfig*`, `eslint.config.js`, `src/app/routes.tsx`, `src/styles/*`, `index.html` | Orquestrador                                                               |
| `src/app/providers.tsx`, `src/app/layout/*`                                                                                                | Orquestrador (delegado ao agente de layout quando o briefing disser)       |
| `src/components/ui/`, `src/stores/`                                                                                                        | Agente de design system                                                    |
| `src/types/`, `src/mocks/`, `src/services/`, `src/lib/`                                                                                    | Agente de dados                                                            |
| `src/components/card3d/`, `src/features/cards/`                                                                                            | Agente de cartões (Etapa 2)                                                |
| `src/components/mascot/`, `src/stores/mascot.ts`                                                                                           | Agente do Fox (Etapa 2). `fox-poses.ts` é a fonte única das imagens do Fox |
| `src/assets/`, `docs/assets-prompts/`                                                                                                      | Codex (imagens)                                                            |

Precisa de dependência ou rota nova? Peça no relatório; o orquestrador aplica.
