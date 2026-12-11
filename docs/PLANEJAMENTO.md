# Focus na Grana — Planejamento do Projeto

> Sistema de finanças pessoais com dashboards, cartões 3D, projeção financeira, carteira de investimentos e um mascote raposa que reage à sua saúde financeira.

| | |
|---|---|
| **Fase 1 (este documento)** | Front-end completo com **dados mockados**: visual, navegação, motion, mascote, escopo fechado |
| **Fase 2** | Integração real: Supabase (banco + auth) e N8N (regras, automações, IA) |
| **Stack** | React + TypeScript (Vite) · N8N · Supabase |

---

## 1. Visão do produto

Um painel pessoal onde você enxerga **para onde vai cada real**, **quanto vai sobrar nos próximos meses** e **onde seu dinheiro está investido** — com uma interface viva, animada e um mascote que funciona como "termômetro emocional" das suas finanças e dá dicas o tempo todo.

**Princípios**
1. **Clareza primeiro** — qualquer número importante aparece em até 1 clique.
2. **Vivo, não parado** — tudo entra, cresce, reage. Mas motion com propósito, nunca atrapalhando a leitura.
3. **Personalizável** — cores, categorias, tags, ícones e cartões do seu jeito.
4. **Mock com contrato real** — os dados mockados já seguem o mesmo formato que o Supabase vai usar, para a Fase 2 ser só "trocar a fonte".

---

## 2. Identidade visual (a partir da logo)

### 2.1 Paleta

| Token | Cor | Uso |
|---|---|---|
| `brand-500` | `#FF5722` | Laranja Focus — CTAs, destaques, gráfico principal |
| `brand-400` | `#FF7A45` | Hover, gradientes |
| `brand-600` | `#E64A19` | Pressed, bordas ativas |
| `brand-200` | `#FFB199` | Detalhes suaves, badges |
| `bg-base` | `#0A0A0A` | Fundo da aplicação (preto da logo) |
| `bg-surface` | `#141414` | Cards |
| `bg-elevated` | `#1E1E1E` | Modais, dropdowns |
| `border` | `#2A2A2A` | Divisórias |
| `text-primary` | `#F2F2F2` | Texto (cinza-claro do "FOCUS") |
| `text-muted` | `#A3A3A3` | Legendas |
| `success` | `#22C55E` | Ganhos, saldo positivo |
| `warning` | `#FACC15` | Atenção |
| `danger` | `#F43F5E` | Estouro, negativo (rosado para não confundir com o laranja da marca) |
| `info` | `#38BDF8` | Investimentos, informativo |

- **Gradiente assinatura:** `linear-gradient(135deg, #FF7A45 0%, #FF5722 50%, #E64A19 100%)`
- **Glow:** sombra laranja difusa (`0 0 40px rgba(255,87,34,.25)`) em elementos de destaque.
- **Temas:** três opções nas configurações — **Escuro**, **Claro** e **Sistema** (segue o sistema operacional, inclusive mudando ao vivo). Padrão na primeira visita: Sistema.
- Todas as cores vêm de **variáveis CSS** (tokens); trocar de tema só troca os valores, com transição suave de cor (~300ms). Nenhum componente usa cor fixa.

#### Tema claro

| Token | Cor | Observação |
|---|---|---|
| `bg-base` | `#FAFAF9` | Fundo off-white quente |
| `bg-surface` | `#FFFFFF` | Cards com sombra suave |
| `bg-elevated` | `#FFFFFF` | Modais com sombra mais forte |
| `border` | `#E7E5E4` | Divisórias |
| `text-primary` | `#0A0A0A` | Preto da logo |
| `text-muted` | `#57534E` | Legendas |
| `brand-500` | `#FF5722` | Mantém o laranja; em texto pequeno sobre branco usar `brand-600` (`#E64A19`) por contraste |
| `success` / `warning` / `danger` / `info` | `#16A34A` / `#CA8A04` / `#E11D48` / `#0284C7` | Versões mais escuras para contraste no claro |

- O cartão 3D e o mascote funcionam nos dois temas (sombras e reflexos ajustados por tema).
- O glow laranja fica mais discreto no tema claro.

### 2.2 Tipografia
- **Títulos / números grandes:** *Outfit* (geométrica e arredondada, próxima do "FOCUS" da logo)
- **Texto / UI:** *Inter*
- **Valores monetários:** `font-variant-numeric: tabular-nums` para os números não "dançarem" nas animações.

### 2.3 Iconografia e forma
- Ícones: **Lucide** (traço consistente) + ícones custom gerados para categorias especiais.
- Raio de borda: 16px em cards, 12px em inputs, 999px em chips/tags.
- O **símbolo da logo (espiral de 4 pás)** vira elemento recorrente: loader girando, marca d'água nos cards, ícone do app.

---

## 3. Mapa de telas (módulos)

```
/                     Dashboard
/cartoes              Cartões (lista 3D) → /cartoes/:id (fatura e detalhes)
/fixas                Despesas fixas e dívidas (recorrentes, parcelamentos, financiamentos)
/variaveis            Gastos variáveis
/ganhos               Receitas (salário, freelas, extras)
/projecao             Projeção financeira (6, 12, 24 meses + cenários)
/carteira             Carteira: contas e dinheiro disponível (corrente, poupança, dinheiro, benefícios)
/investimentos        Meus investimentos
/metas                Metas financeiras configuráveis → /metas/:id (detalhe e histórico)
/dicas                Dicas de investimento e educação financeira
/personalizar         Categorias, tags, cores e ícones
/configuracoes        Perfil, preferências, tema, mascote
```

Layout base: **sidebar recolhível** (ícones + labels) à esquerda, **topbar** com seletor de mês, busca global, alternador rápido de tema e o **mascote** fixo no canto inferior direito com balão de dica.

**Responsivo (site que se adapta ao celular, sem PWA nesta fase):**
- Breakpoints: celular (< 640px), tablet (640–1024px), desktop (> 1024px).
- No celular: sidebar vira **barra inferior** com 4 atalhos + menu "Mais"; botão flutuante de lançamento rápido; tabelas viram listas de cards; gráficos simplificados; mascote vira avatar pequeno que abre a dica num bottom sheet.
- No celular o cartão 3D responde a toque/arraste (e ao giroscópio, se o navegador permitir) no lugar do mouse.

---

## 4. Funcionalidades por módulo

### 4.1 Dashboard
- **Painel "Carteira × Despesas"** (destaque no topo, primeira coisa que aparece):
  - **Quanto tenho na carteira:** soma do saldo das contas e do dinheiro disponível, com o detalhe por conta ao passar o mouse/tocar.
  - **Quanto tenho de despesas no mês:** fixas + variáveis + faturas que vencem no mês, separadas em **já pago** e **a pagar**.
  - **Sobra prevista:** carteira − despesas a pagar. Verde se sobra, amarelo se fica apertado (sobra menor que 10% das despesas), vermelho se falta.
  - Barra comparativa animada (carteira vs. despesas) e a frase do Fox: "sua carteira cobre suas contas do mês com folga de R$ X" ou "faltam R$ X para fechar o mês".
  - Linha secundária com o **patrimônio total**: carteira + investimentos − dívidas restantes.
- **KPIs** (com contagem animada): Saldo do mês (receitas − despesas) · Receitas · Despesas · Total investido · Score de saúde financeira.
- **Gráfico de fluxo** receitas × despesas dos últimos 6 meses (barras + linha de saldo).
- **Rosca de gastos por categoria** (clique filtra o restante da tela).
- **Próximos vencimentos** (faturas e contas fixas dos próximos 15 dias), com selo "vence hoje / atrasado".
- **Uso dos cartões** — mini-cartões com barra de limite utilizado.
- **Mini projeção** — linha do saldo previsto para os próximos 6 meses.
- **Metas prioritárias** — as 3 primeiras metas com anel de progresso e "faltam R$ X / guarde R$ Y por mês".
- **Card do mascote** — reação + dica contextual do momento.
- Seletor de período global (mês atual, mês anterior, personalizado).

### 4.2 Cartões (destaque visual)
- **Cadastro:** apelido, banco, bandeira, **apenas os 4 últimos dígitos**, limite, dia de fechamento, dia de vencimento, cor/tema, textura.
  - ⚠️ Nunca guardamos número completo, CVV ou validade — não é necessário para controle financeiro e evita risco.
- **Cartão 3D realista:**
  - Tilt com o mouse (perspectiva + rotação X/Y), reflexo de luz que segue o cursor, chip metálico, relevo nos números.
  - Flip para o verso ao clicar (verso mostra limite, fechamento, vencimento).
  - Texturas geradas pelo Codex: metal escovado, fibra de carbono, holográfico, gradientes por banco, "black", "laranja Focus".
  - No cadastro, o cartão **se monta ao vivo** enquanto o formulário é preenchido.
- **Detalhe do cartão:** fatura atual e próximas (com parcelas futuras), limite disponível, compras por categoria, linha do tempo.
- Carrossel/"wallet" empilhada com animação ao trocar de cartão.

### 4.3 Despesas fixas e dívidas
- Tipos: **recorrente** (aluguel, internet, streaming), **parcelamento** (x de N), **financiamento/empréstimo** (saldo devedor, juros, parcelas restantes).
- Status: pago / pendente / atrasado — marcar como pago com animação de check.
- Barra de progresso para dívidas ("faltam 14 de 48 parcelas").
- Visão em lista e em **calendário do mês**.

### 4.4 Gastos variáveis
- Lançamento rápido (atalho global `N` + botão flutuante): valor, descrição, categoria, tags, forma de pagamento (débito/pix/dinheiro/cartão X), data.
- Compra no cartão com parcelamento já distribui nas faturas futuras.
- Tabela com **filtros combináveis** (período, categoria, tag, cartão, faixa de valor, texto) e chips de filtro ativo.
- Agrupamento por dia com subtotal.

### 4.5 Ganhos
- Fixos (salário) e variáveis (freela, venda, reembolso, 13º, PLR).
- Recorrência e data prevista vs. recebida.
- Gráfico de composição da renda.

### 4.6 Projeção financeira
- Linha do saldo acumulado mês a mês para **6 / 12 / 24 meses**, considerando: receitas recorrentes, despesas fixas, parcelas futuras dos cartões, média de gastos variáveis e aportes.
- **Simulador de cenários** com sliders: "e se eu cortar X% em lazer?", "e se eu ganhar +R$ 500?", "e se eu aportar R$ 300/mês?" — o gráfico se redesenha animado.
- Comparativo cenário atual × cenário simulado (duas linhas).
- Alertas: "em agosto o saldo fica negativo".
- Fase 1: cálculo feito no front com os mocks. Fase 2: pode migrar para N8N.

### 4.6.1 Carteira (contas e dinheiro disponível)
- Cadastro de contas: nome, tipo (conta corrente, poupança, conta digital, dinheiro em espécie, vale-alimentação/refeição), instituição, saldo inicial, cor e ícone, e se entra ou não no total da carteira.
- Saldo de cada conta = saldo inicial + entradas − saídas pagas por ela (débito, pix, dinheiro, pagamento de fatura).
- Compras no cartão de crédito **não** saem da carteira na hora: saem quando a fatura é paga.
- Ajuste manual de saldo ("conferi o app do banco e está R$ X") e transferência entre contas.
- Visão em cards com o saldo de cada conta e a evolução do total da carteira no mês.

### 4.7 Investimentos
- Cadastro: tipo (reserva de emergência, CDB, Tesouro, LCI/LCA, ações, FIIs, cripto, previdência, outros), instituição, valor aplicado, valor atual, data, vencimento, liquidez, objetivo.
- Distribuição da carteira (rosca/treemap), evolução do patrimônio, rentabilidade por ativo.
- Indicador da **reserva de emergência** (meses de despesas cobertos).

### 4.7.1 Metas financeiras (configuráveis)
- **Criar meta:** nome, valor-alvo, prazo (data), valor inicial, ícone/cor/imagem de capa, categoria da meta (reserva, viagem, compra, quitar dívida, investimento, livre) e descrição.
- **Como a meta é alimentada** (configurável por meta):
  - aporte manual ("guardei R$ 200 hoje");
  - aporte automático mensal previsto (entra na projeção financeira);
  - vinculada a investimentos da carteira (o valor atual dos investimentos vinculados conta como progresso);
  - para metas de "quitar dívida", vinculada a uma dívida da seção 4.3 (progresso = parcelas pagas).
- **Acompanhamento:** barra/anel de progresso animado, quanto falta, **quanto guardar por mês para chegar no prazo**, status (no ritmo / atrasada / adiantada / concluída), histórico de aportes em gráfico.
- **Marcos** configuráveis (25%, 50%, 75%, 100% ou personalizados) com reação do mascote em cada um; na conclusão, confete + mascote `celebrate`.
- Ações: editar, pausar, arquivar, reordenar por prioridade, duplicar.
- **Integrações internas:** metas aparecem no Dashboard (as 3 prioritárias), entram na Projeção (aportes previstos) e o simulador mostra "com esse cenário você bate a meta X em [mês]".

### 4.8 Dicas de investimento
- Biblioteca de conteúdo **educativo** em cards: conceitos (reserva, juros compostos, renda fixa × variável, diversificação), checklists e mini-calculadoras (juros compostos, quanto preciso para X).
- Dicas contextuais do mascote baseadas no seu status (ex.: "você ainda não tem reserva de emergência — que tal começar por ela?").
- Observação: o conteúdo é educativo e genérico, não recomendação personalizada de compra de ativos.

### 4.9 Personalização (categorias, tags, cores)
- **Categorias** com nome, cor, ícone, tipo (receita/despesa/investimento) e descrição. Já vem com um conjunto padrão (Moradia, Alimentação, Transporte, Lazer, Saúde, Educação, Assinaturas…).
- **Tags** livres ou vinculadas a uma categoria (ex.: categoria Alimentação → tags `ifood`, `mercado`, `restaurante`). Criação inline ao lançar um gasto.
- Seletor de cor com paleta sugerida + hex livre; seletor de ícones com busca.
- Preview ao vivo de como a categoria aparece nos gráficos e chips.
- Reordenar com drag & drop; arquivar em vez de excluir.

### 4.10 Configurações
- Perfil, moeda (BRL), dia de início do mês financeiro, tema (**Escuro / Claro / Sistema**, com preview), intensidade das animações (normal / reduzida), mascote ligado/desligado e frequência das dicas.

---

## 5. Mascote — a raposa

### 5.1 Personalidade
Nome: **Fox**. Raposa fofinha, laranja da marca (`#FF5722`) com detalhes creme e pontas pretas, olhos grandes e expressivos. Tom: amigo esperto, bem-humorado, nunca julgador.

### 5.2 Expressões e poses a pedir ao Codex

| # | Estado | Expressão / pose | Quando aparece |
|---|---|---|---|
| 1 | `idle` | Neutra, sorriso leve, de pé | Padrão |
| 2 | `wave` | Acenando | Boas-vindas / login |
| 3 | `happy` | Feliz, olhos fechados de alegria | Saldo positivo, conta paga |
| 4 | `celebrate` | Pulando com confete | Meta concluída ou marco atingido, mês fechou no azul |
| 5 | `proud` | Peito estufado, segurando moeda | Investimento cadastrado, reserva completa |
| 6 | `thinking` | Pata no queixo, lâmpada | Exibindo dica |
| 7 | `pointing` | Apontando para o lado | Onboarding / tooltip guiado |
| 8 | `worried` | Sobrancelhas tensas, suor | Uso do cartão > 70%, gasto acima da média |
| 9 | `alert` | Orelhas em pé, assustada | Conta atrasada, saldo projetado negativo |
| 10 | `sad` | Orelhas baixas | Mês fechou negativo |
| 11 | `sleeping` | Dormindo enrolada na cauda | Estados vazios (sem dados) |
| 12 | `counting` | Contando moedas / calculadora | Loading / processando projeção |
| 13 | `investing` | Regando planta de moedas | Tela de investimentos |
| 14 | `searching` | Com lupa | Busca / filtros sem resultado |
| 15 | `avatar` | Só o rosto, circular | Ícone do mascote, favicon alternativo |

**Especificação para o Codex:** mesmo personagem em todas as imagens (consistência é o mais importante), estilo 3D fofo/semi-flat, fundo **transparente (PNG)**, 1024×1024, enquadramento e escala iguais, iluminação suave, paleta da marca.

### 5.3 Motor de reações (lógica)
Um `useMascot()` calcula o estado a partir dos dados:

```
prioridade: alert > worried > sad > celebrate > proud > happy > idle
- conta atrasada ou saldo projetado < 0           → alert
- carteira não cobre as despesas a pagar do mês   → alert
- uso de cartão > 70% ou categoria > 120% da média → worried
- mês fechado negativo                             → sad
- meta atrasada (fora do ritmo para o prazo)       → worried
- meta concluída, marco de meta ou reserva atingida → celebrate
- novo investimento                                → proud
- saldo do mês positivo                            → happy
```

Cada estado tem um banco de frases/dicas (rotacionam a cada X minutos ou ao trocar de tela). Na Fase 2 as dicas podem vir de IA via N8N.

### 5.4 Animação do mascote
- Idle: "respiração" (scale leve) + flutuação vertical em loop.
- Troca de estado: squash & stretch + troca de imagem com crossfade.
- Balão de fala digita o texto (efeito máquina de escrever) e some sozinho.
- Clique no mascote: ele reage (pulinho) e mostra outra dica.

---

## 6. Motion & transições

| Onde | Efeito |
|---|---|
| Troca de página | Fade + slide sutil (8–16px), 250ms |
| Listas e cards | Entrada em cascata (stagger 40ms) |
| KPIs | Contagem animada do número (count-up) |
| Gráficos | Desenho progressivo das linhas, barras crescendo, rosca girando ao montar |
| Filtros | Itens reorganizam com layout animation (sem "pulos") |
| Cartões | Tilt 3D + brilho seguindo o cursor, flip, empilhamento tipo wallet |
| Botões / chips | Hover com escala 1.03 e glow laranja; tap com escala 0.97 |
| Modais / drawers | Spring vindo de baixo/lado com backdrop blur |
| Ações concluídas | Check animado, confete em conquistas |
| Carregamento | Skeleton com shimmer + logo-espiral girando |
| Fundo | Gradiente laranja muito sutil em movimento lento no header do dashboard |

- Biblioteca: **Motion (Framer Motion)**.
- Respeitar `prefers-reduced-motion` e a opção "animações reduzidas" das configurações.
- Durações curtas (150–400ms) e easing com spring — "vivo" sem ficar lento.

---

## 7. Arquitetura do front (Fase 1)

### 7.1 Bibliotecas
| Necessidade | Escolha |
|---|---|
| Build | Vite + React 19 + TypeScript |
| Estilo | Tailwind CSS (tokens da paleta) + shadcn/ui como base de componentes |
| Animação | Motion (Framer Motion) |
| Rotas | React Router |
| Estado | Zustand (com persistência em localStorage para os mocks) |
| Dados assíncronos | TanStack Query (já prepara para a API real) |
| Gráficos | Recharts |
| Formulários | React Hook Form + Zod |
| Datas | date-fns (pt-BR) |
| Ícones | Lucide |
| Cartão 3D | CSS 3D transforms + Motion (leve e realista). React Three Fiber só se quisermos ir além |
| Confete | canvas-confetti |

### 7.2 Estrutura de pastas
```
src/
  app/              rotas, layout, providers
  assets/
    brand/          logo, símbolo
    mascot/         PNGs gerados pelo Codex
    cards/          texturas dos cartões geradas pelo Codex
  components/
    ui/             botões, inputs, modal, chips (design system)
    charts/
    mascot/         <Mascot/>, <SpeechBubble/>
    card3d/         <CreditCard3D/>
  features/
    dashboard/ cards/ fixed/ variable/ income/
    projection/ investments/ goals/ tips/ customize/ settings/
  services/         camada de dados (interface única)
    mock/           implementação mockada (Fase 1)
    api/            implementação Supabase/N8N (Fase 2)
  mocks/            dados fake realistas (12 meses de histórico)
  types/            entidades (mesmo formato do banco)
  lib/              formatação BRL, cálculos de projeção, score
  styles/
```

### 7.3 Regra de ouro para a Fase 2 ser fácil
Os componentes **nunca** leem o mock direto. Eles chamam `services/` (ex.: `transactionsService.list(filtros)`), que na Fase 1 devolve dados do mock e na Fase 2 passa a chamar Supabase/N8N — sem mexer nas telas.

### 7.4 Entidades (já no formato do futuro banco)
```
Account         id, name, type (checking|savings|digital|cash|benefit), institution, initialBalance,
                color, icon, includeInWallet, archived
Card            id, nickname, bank, brand, last4, limit, closingDay, dueDay, theme, texture
Category        id, name, color, icon, kind (income|expense|investment), description, order, archived
Tag             id, name, color, categoryId?
Transaction     id, kind (income|fixed|variable), amount, date, description,
                categoryId, tagIds[], paymentMethod, accountId?, cardId?, installment {n, total}?,
                recurrence?, status (paid|pending|overdue)
Debt            id, name, type (recurring|installment|loan), totalAmount, installmentAmount,
                installmentsTotal, installmentsPaid, interestRate?, dueDay, categoryId
Investment      id, type, institution, investedAmount, currentAmount, date, maturity?,
                liquidity, goal?
Goal            id, name, targetAmount, initialAmount, deadline, kind (reserve|trip|purchase|
                payoff|investment|custom), icon, color, cover?, description,
                fundingMode (manual|monthly|linkedInvestments|linkedDebt),
                monthlyContribution?, linkedInvestmentIds[]?, linkedDebtId?,
                milestones[] (percentuais), priority, status (active|paused|done|archived)
GoalContribution id, goalId, amount, date, note?
Tip             id, title, body, tags[], triggerStatus?
Settings        theme (dark|light|system), monthStartDay, reducedMotion, mascotEnabled, tipsFrequency
```

### 7.5 Dados mockados
- 12 meses de histórico realista (salário, aluguel, mercado, iFood, Uber, assinaturas, parcelamentos).
- 3 contas na carteira (corrente, poupança, dinheiro) com saldos coerentes com o histórico, 3–4 cartões com temas diferentes, 2 financiamentos, 5–6 investimentos, 4 metas (uma de cada forma de alimentação, uma concluída e uma atrasada).
- **Todos os dados de teste são fictícios** (nomes, valores, bancos genéricos): o repositório é público.
- Botões de "cenário de teste" em dev para forçar estados do mascote (mês negativo, cartão estourado etc.).

---

## 8. Assets via Codex

| Lote | Conteúdo |
|---|---|
| Mascote | As 15 expressões/poses da seção 5.2 (PNG transparente, 1024×1024) |
| Cartões | Texturas: metal escovado, carbono, holográfico, black, laranja Focus, + 4 gradientes; chip metálico; brilho/reflexo |
| Ilustrações | Estados vazios por tela (raposa + objeto do contexto), tela de boas-vindas |
| Categorias | Ícones especiais no estilo do mascote (opcional) |

**Fluxo:** os prompts ficam versionados em `docs/assets-prompts/`; o Codex gera; eu reviso consistência; o que não ficar bom volta com ajuste. Primeiro passo é um **teste com 1 expressão + 1 textura de cartão** para validar estilo antes de gerar o lote inteiro.

---

## 9. GitHub

- Repositório: `focus-na-grana`, **público**.
- Por ser público: nenhum dado financeiro real, nenhuma chave, URL de webhook do N8N ou credencial do Supabase vai para o repo — só `.env.example` com valores vazios. Na Fase 2, as chaves ficam em variáveis de ambiente e a segurança vem do RLS do Supabase.
- Licença: MIT (a confirmar) e README com screenshots.
- `.gitignore`: Node/Vite (`node_modules`, `dist`, `.vite`, logs), `.env*` (exceto `.env.example`), arquivos de IDE/SO, `supabase/.temp`, exports do N8N com credenciais.
- Branch `main` protegida; trabalho em branches `feat/*` com PRs.
- README com visão, stack e como rodar.

---

## 10. Roadmap da Fase 1

| Etapa | Entregas |
|---|---|
| **0. Setup** | Repo GitHub + .gitignore, Vite/React/TS, Tailwind com tokens dos temas, lint/format, rotas vazias. Teste de geração com o Codex (1 Fox + 1 cartão) |
| **1. Fundação** | Design system nos temas Escuro/Claro/Sistema, layout responsivo (sidebar ↔ barra inferior), transições; tipos, mocks, services; lote completo do Fox |
| **2. Fox + Cartões** | Componente do Fox e balão de dicas; cartão 3D com cadastro ao vivo e detalhe/fatura; texturas de cartão e ilustrações de estado vazio |
| **3. Dashboard + Lançamentos** | KPIs, gráficos, vencimentos; fixas/dívidas com calendário, ganhos, gastos variáveis com filtros combináveis |
| **4. Projeção + Personalização + Investimentos** | Simulador de cenários, motor do Fox e score; categorias, tags, cores, ícones; carteira de investimentos |
| **5. Metas + Dicas + Configurações** | Metas configuráveis, biblioteca de dicas e calculadoras, configurações; capas das metas e ícones especiais |
| **6. Polimento** | Responsivo, acessibilidade nos dois temas, motion, estados vazios/erro, README, revisão completa |

**Critério de pronto da Fase 1:** todas as telas navegáveis com mocks, CRUD funcionando localmente (persistido no navegador), mascote reagindo a todos os estados, cartões 3D funcionando, sem erros de TypeScript.

---

## 11. Prévia da Fase 2 (integrações)

- **Supabase:** tabelas das entidades da seção 7.4, Auth (e-mail/Google), **RLS** por usuário, Storage para texturas customizadas.
- **N8N:** regras e automações — cálculo de projeção, alertas de vencimento (e-mail/WhatsApp/Telegram), dicas do mascote geradas por IA, importação de fatura/extrato (CSV/OFX/PDF), atualização de rentabilidade dos investimentos.
- Sugestão de arquitetura: CRUD simples direto no Supabase (com RLS, mais rápido) e N8N para lógica e automações. A decidir no início da Fase 2.

---

## 12. Decisões tomadas

| # | Tema | Decisão |
|---|---|---|
| 1 | Nome do mascote | **Fox** |
| 2 | Repositório | **Público** (`focus-na-grana`) — só dados fictícios e nenhum segredo no repo |
| 3 | Temas | **Escuro, Claro e Sistema** já na Fase 1 |
| 4 | Mobile | **Site responsivo** (sem PWA nesta fase) |
| 5 | Metas | **Incluídas e configuráveis** (seção 4.7.1) |
