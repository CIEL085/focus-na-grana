# Checklist da Fase 1

Cada item vem de `docs/PLANEJAMENTO.md`. Marcar só depois de integrado, revisado e conferido nos temas Escuro e Claro
e em 375px, 768px e 1440px.

## Etapa 0 — Setup

- [x] Plugins e skills do projeto instalados e registrados em `docs/FERRAMENTAS.md`
- [x] Repositório público `focus-na-grana` criado
- [x] `.gitignore`, `README.md`, `LICENSE` (MIT)
- [x] Vite + React 19 + TypeScript estrito
- [x] Tailwind ligado a variáveis CSS com os tokens dos temas Escuro e Claro (§2.1)
- [x] Script anti-flash de tema no `index.html` (padrão: Sistema)
- [x] Fontes Outfit + Inter; utilitário `tabular` para `tabular-nums`
- [x] ESLint + Prettier; scripts `typecheck`, `lint`, `build`
- [x] Rotas vazias de todas as telas (§3)
- [x] `.env.example` com valores vazios
- [x] Teste do Codex: Fox `idle` + textura "laranja Focus" aprovados nos fundos escuro e claro

## Identidade visual (§2)

- [x] Paleta do tema Escuro em tokens
- [x] Paleta do tema Claro em tokens (texto pequeno laranja usa `#B93C10`: o `brand-600` dá só 3,9:1 no branco)
- [x] Gradiente assinatura e glow (mais discreto no Claro)
- [x] Temas Escuro, Claro e Sistema (acompanha `prefers-color-scheme` ao vivo), transição de cor ~300ms
- [x] Nenhuma cor fixa em componente
- [x] Raios: 16px cards, 12px inputs, 999px chips
- [ ] Espiral da logo como loader, marca d'água e ícone

## Layout e responsivo (§3)

- [x] Sidebar recolhível com ícones e labels
- [x] Topbar: seletor de mês, busca global, alternador de tema
- [ ] Fox fixo no canto inferior direito com balão
- [x] Celular: barra inferior com 4 atalhos + "Mais"
- [x] Celular: botão flutuante de lançamento rápido
- [ ] Celular: tabelas viram cards; gráficos simplificados
- [ ] Celular: Fox vira avatar e a dica abre em bottom sheet
- [ ] Celular: cartão 3D responde a toque/arraste (e giroscópio, se permitido)

## Dashboard (§4.1)

- [ ] Painel Carteira × Despesas no topo: carteira (detalhe por conta), despesas pagas/a pagar, sobra prevista
- [ ] Cores da sobra: verde / amarelo (< 10% das despesas) / vermelho
- [ ] Barra comparativa animada e frase do Fox
- [ ] Patrimônio total = carteira + investimentos − dívidas restantes
- [ ] KPIs com count-up: saldo do mês, receitas, despesas, total investido, score
- [ ] Fluxo receitas × despesas dos últimos 6 meses (barras + linha)
- [ ] Rosca por categoria que filtra a tela
- [ ] Próximos vencimentos (15 dias) com selo "vence hoje / atrasado"
- [ ] Uso dos cartões (mini-cartões com barra de limite)
- [ ] Mini projeção de 6 meses
- [ ] Metas prioritárias (3) com anel, "faltam R$ X / guarde R$ Y por mês"
- [ ] Card do Fox com reação e dica
- [ ] Seletor de período global

## Carteira (§4.6.1)

- [ ] CRUD de contas (corrente, poupança, digital, dinheiro, benefício; entra ou não no total)
- [ ] Saldo = saldo inicial + entradas − saídas pagas pela conta
- [ ] Compra no crédito só sai da carteira quando a fatura é paga
- [ ] Ajuste manual de saldo
- [ ] Transferência entre contas
- [ ] Cards por conta e evolução do total no mês

## Cartões (§4.2)

- [ ] Cadastro: apelido, banco, bandeira, 4 últimos dígitos, limite, fechamento, vencimento, cor, textura
- [ ] Nunca número completo, CVV ou validade (nem em mock)
- [ ] Cartão 3D: tilt, reflexo seguindo o cursor, chip, relevo
- [ ] Flip para o verso (limite, fechamento, vencimento)
- [ ] Cartão se monta ao vivo no cadastro
- [ ] Wallet empilhada com animação
- [ ] Detalhe: fatura atual e próximas, parcelas futuras, limite disponível, compras por categoria, linha do tempo
- [ ] Total da fatura = soma das compras do ciclo; parcela cai na fatura certa pelo dia de fechamento

## Despesas fixas e dívidas (§4.3)

- [ ] Tipos: recorrente, parcelamento, financiamento/empréstimo
- [ ] Status pago / pendente / atrasado; marcar pago com check animado
- [ ] Barra de progresso das dívidas ("faltam X de N")
- [ ] Visão em lista e em calendário do mês

## Gastos variáveis (§4.4)

- [ ] Lançamento rápido (atalho `N` + botão flutuante)
- [ ] Compra parcelada no cartão distribui nas faturas futuras
- [ ] Filtros combináveis (período, categoria, tag, cartão, faixa de valor, texto) com chips
- [ ] Agrupamento por dia com subtotal

## Ganhos (§4.5)

- [ ] Fixos e variáveis
- [ ] Recorrência e data prevista vs. recebida
- [ ] Gráfico de composição da renda

## Projeção (§4.6)

- [ ] Saldo acumulado em 6 / 12 / 24 meses
- [ ] Considera receitas, fixas, parcelas futuras, média de variáveis e aportes das metas
- [ ] Simulador com sliders (corte %, renda extra, aporte mensal) redesenhando animado
- [ ] Linhas cenário atual × simulado
- [ ] Alertas de saldo negativo
- [ ] "Com esse cenário você bate a meta X em [mês]"

## Investimentos (§4.7)

- [ ] CRUD (tipo, instituição, aplicado, atual, data, vencimento, liquidez, objetivo)
- [ ] Distribuição (rosca/treemap), evolução e rentabilidade por ativo
- [ ] Indicador de reserva de emergência (meses cobertos)

## Metas (§4.7.1)

- [ ] Criar/editar: nome, alvo, prazo, valor inicial, ícone/cor/capa, tipo, descrição
- [ ] Alimentação: manual, mensal, vinculada a investimentos, vinculada a dívida
- [ ] Progresso animado, quanto falta, "guarde R$ Y por mês" = (alvo − atual) ÷ meses até o prazo
- [ ] Status: no ritmo / atrasada / adiantada / concluída
- [ ] Histórico de aportes em gráfico
- [ ] Marcos configuráveis com reação do Fox; confete + `celebrate` na conclusão
- [ ] Pausar, arquivar, reordenar, duplicar
- [ ] `/metas/:id` com detalhe e histórico
- [ ] Integração com Dashboard e Projeção

## Dicas (§4.8)

- [ ] Biblioteca educativa (conceitos, checklists)
- [ ] Mini-calculadoras (juros compostos, quanto preciso para X)
- [ ] Dicas contextuais do Fox; nunca recomendação de ativo específico

## Personalização (§4.9)

- [ ] CRUD de categorias (nome, cor, ícone, tipo, descrição) com conjunto padrão
- [ ] Tags livres ou vinculadas; criação inline ao lançar
- [ ] Seletor de cor (paleta + hex) e de ícones com busca
- [ ] Preview ao vivo
- [ ] Drag & drop para reordenar; arquivar em vez de excluir

## Configurações (§4.10)

- [ ] Perfil, moeda BRL, dia de início do mês financeiro
- [ ] Tema Escuro / Claro / Sistema com preview
- [ ] Animações normal / reduzida
- [ ] Fox ligado/desligado e frequência das dicas

## Fox (§5)

- [x] 15 poses geradas pelo Codex (PNG transparente 1024×1024, mesmo personagem)
- [ ] `<Mascot/>` e `<SpeechBubble/>` (bottom sheet no celular)
- [ ] `useMascot()` com a prioridade alert > worried > sad > celebrate > proud > happy > idle
- [ ] Todos os gatilhos da §5.3, incluindo metas e marcos
- [ ] Banco de frases por estado, com rotação
- [ ] Animações: respiração, flutuação, squash & stretch, crossfade, máquina de escrever, pulinho no clique
- [ ] Botões de cenário de teste em dev para forçar estados

## Motion (§6)

- [x] Troca de página (fade + slide 8–16px, 250ms)
- [x] Stagger de 40ms em listas
- [ ] Gráficos com desenho progressivo
- [ ] Layout animation nos filtros
- [x] Hover 1.03 + glow, tap 0.97
- [x] Modais e drawers com spring e backdrop blur
- [x] Skeleton com shimmer + espiral
- [ ] Gradiente sutil em movimento no header do dashboard
- [ ] `prefers-reduced-motion` e opção "animações reduzidas" respeitados em tudo

## Arquitetura e dados (§7)

- [x] Tipos de `src/types` no formato do futuro banco (§7.4)
- [x] `src/services` com interface única + implementação mock; componentes nunca importam mocks
- [x] Mocks: 12 meses, 3 contas, 3–4 cartões, 2 financiamentos, 5–6 investimentos, 4 metas — tudo fictício
- [x] CRUD local persistido no navegador
- [ ] `src/lib`: BRL, datas pt-BR, cálculos de fatura, projeção, score, ritmo de meta (Etapa 1: falta projeção e score)

## Assets (§8)

- [x] Prompts versionados em `docs/assets-prompts/`
- [ ] Texturas de cartão (metal, carbono, holográfico, black, laranja Focus, 4 gradientes), chip, reflexo
- [ ] Ilustrações de estado vazio por tela e boas-vindas
- [ ] Capas das metas por tipo e ícones especiais de categoria

## Fechamento da fase

- [ ] Acessibilidade AA nos dois temas (contraste, foco, teclado)
- [ ] Estados vazio / erro / carregamento em todas as telas
- [ ] README com screenshots nos dois temas
- [ ] `typecheck`, `lint` e `build` verdes
- [ ] Nenhum achado de revisão em aberto sem justificativa
- [ ] Checagem final de segredos para repo público
- [ ] `docs/RELATORIO-FASE-1.md`
