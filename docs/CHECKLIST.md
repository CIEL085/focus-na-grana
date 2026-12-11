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
- [x] Espiral da logo como loader, marca d'água e ícone

## Layout e responsivo (§3)

- [x] Sidebar recolhível com ícones e labels
- [x] Topbar: seletor de mês, busca global, alternador de tema
- [x] Fox fixo no canto inferior direito com balão
- [x] Celular: barra inferior com 4 atalhos + "Mais"
- [x] Celular: botão flutuante de lançamento rápido
- [x] Celular: tabelas viram cards; gráficos simplificados
- [x] Celular: Fox vira avatar e a dica abre em bottom sheet
- [x] Celular: cartão 3D responde a toque/arraste (giroscópio ficou de fora: opcional, sem permissão nativa sem gesto)

## Dashboard (§4.1)

- [x] Painel Carteira × Despesas no topo: carteira (detalhe por conta), despesas pagas/a pagar, sobra prevista
- [x] Cores da sobra: verde / amarelo (< 10% das despesas) / vermelho
- [x] Barra comparativa animada e frase do Fox
- [x] Patrimônio total = carteira + investimentos − dívidas restantes
- [x] KPIs com count-up: saldo do mês, receitas, despesas, total investido, score
- [x] Fluxo receitas × despesas dos últimos 6 meses (barras + linha)
- [x] Rosca por categoria que filtra a tela
- [x] Próximos vencimentos (15 dias) com selo "vence hoje / atrasado"
- [x] Uso dos cartões (mini-cartões com barra de limite)
- [x] Mini projeção de 6 meses
- [x] Metas prioritárias (3) com anel, "faltam R$ X / guarde R$ Y por mês"
- [x] Card do Fox com reação e dica
- [x] Seletor de período global

## Carteira (§4.6.1)

- [x] CRUD de contas (corrente, poupança, digital, dinheiro, benefício; entra ou não no total)
- [x] Saldo = saldo inicial + entradas − saídas pagas pela conta
- [x] Compra no crédito só sai da carteira quando a fatura é paga
- [x] Ajuste manual de saldo
- [x] Transferência entre contas
- [x] Cards por conta e evolução do total no mês

## Cartões (§4.2)

- [x] Cadastro: apelido, banco, bandeira, 4 últimos dígitos, limite, fechamento, vencimento, cor, textura
- [x] Nunca número completo, CVV ou validade (nem em mock)
- [x] Cartão 3D: tilt, reflexo seguindo o cursor, chip, relevo
- [x] Flip para o verso (limite, fechamento, vencimento)
- [x] Cartão se monta ao vivo no cadastro
- [x] Wallet empilhada com animação
- [x] Detalhe: fatura atual e próximas, parcelas futuras, limite disponível, compras por categoria, linha do tempo
- [x] Total da fatura = soma das compras do ciclo; parcela cai na fatura certa pelo dia de fechamento

## Despesas fixas e dívidas (§4.3)

- [x] Tipos: recorrente, parcelamento, financiamento/empréstimo
- [x] Status pago / pendente / atrasado; marcar pago com check animado
- [x] Barra de progresso das dívidas ("faltam X de N")
- [x] Visão em lista e em calendário do mês

## Gastos variáveis (§4.4)

- [x] Lançamento rápido (atalho `N` + botão flutuante)
- [x] Compra parcelada no cartão distribui nas faturas futuras
- [x] Filtros combináveis (período, categoria, tag, cartão, faixa de valor, texto) com chips
- [x] Agrupamento por dia com subtotal

## Ganhos (§4.5)

- [x] Fixos e variáveis
- [x] Recorrência e data prevista vs. recebida (previsto × recebido pelo status; o modelo não guarda a data efetiva)
- [x] Gráfico de composição da renda

## Projeção (§4.6)

- [x] Saldo acumulado em 6 / 12 / 24 meses
- [x] Considera receitas, fixas, parcelas futuras, média de variáveis e aportes das metas
- [x] Simulador com sliders (corte %, renda extra, aporte mensal) redesenhando animado
- [x] Linhas cenário atual × simulado
- [x] Alertas de saldo negativo
- [x] "Com esse cenário você bate a meta X em [mês]"

## Investimentos (§4.7)

- [x] CRUD (tipo, instituição, aplicado, atual, data, vencimento, liquidez, objetivo)
- [x] Distribuição (rosca/treemap), evolução e rentabilidade por ativo
- [x] Indicador de reserva de emergência (meses cobertos)

## Metas (§4.7.1)

- [x] Criar/editar: nome, alvo, prazo, valor inicial, ícone/cor/capa, tipo, descrição
- [x] Alimentação: manual, mensal, vinculada a investimentos, vinculada a dívida
- [x] Progresso animado, quanto falta, "guarde R$ Y por mês" = (alvo − atual) ÷ meses até o prazo
- [x] Status: no ritmo / atrasada / adiantada / concluída
- [x] Histórico de aportes em gráfico
- [x] Marcos configuráveis com reação do Fox; confete + `celebrate` na conclusão
- [x] Pausar, arquivar, reordenar, duplicar
- [x] `/metas/:id` com detalhe e histórico
- [x] Integração com Dashboard e Projeção

## Dicas (§4.8)

- [x] Biblioteca educativa (conceitos, checklists)
- [x] Mini-calculadoras (juros compostos, quanto preciso para X)
- [x] Dicas contextuais do Fox; nunca recomendação de ativo específico

## Personalização (§4.9)

- [x] CRUD de categorias (nome, cor, ícone, tipo, descrição) com conjunto padrão
- [x] Tags livres ou vinculadas; criação inline ao lançar
- [x] Seletor de cor (paleta + hex) e de ícones com busca
- [x] Preview ao vivo
- [x] Drag & drop para reordenar; arquivar em vez de excluir

## Configurações (§4.10)

- [x] Perfil, moeda BRL, dia de início do mês financeiro (o dia é salvo; aplicar nos cálculos fica para a Fase 2, ver CONTRATOS)
- [x] Tema Escuro / Claro / Sistema com preview
- [x] Animações normal / reduzida
- [x] Fox ligado/desligado e frequência das dicas

## Fox (§5)

- [x] 15 poses geradas pelo Codex (PNG transparente 1024×1024, mesmo personagem)
- [x] `<Mascot/>` e `<SpeechBubble/>` (bottom sheet no celular)
- [x] `useMascot()` com a prioridade alert > worried > sad > celebrate > proud > happy > idle
- [x] Todos os gatilhos da §5.3, incluindo metas e marcos
- [x] Banco de frases por estado, com rotação
- [x] Animações: respiração, flutuação, squash & stretch, crossfade, máquina de escrever, pulinho no clique
- [x] Botões de cenário de teste em dev para forçar estados

## Motion (§6)

- [x] Troca de página (fade + slide 8–16px, 250ms)
- [x] Stagger de 40ms em listas
- [x] Gráficos com desenho progressivo
- [x] Layout animation nos filtros
- [x] Hover 1.03 + glow, tap 0.97
- [x] Modais e drawers com spring e backdrop blur
- [x] Skeleton com shimmer + espiral
- [x] Gradiente sutil em movimento no header do dashboard
- [x] `prefers-reduced-motion` e opção "animações reduzidas" respeitados em tudo

## Arquitetura e dados (§7)

- [x] Tipos de `src/types` no formato do futuro banco (§7.4)
- [x] `src/services` com interface única + implementação mock; componentes nunca importam mocks
- [x] Mocks: 12 meses, 3 contas, 3–4 cartões, 2 financiamentos, 5–6 investimentos, 4 metas — tudo fictício
- [x] CRUD local persistido no navegador
- [x] `src/lib`: BRL, datas pt-BR, cálculos de fatura, projeção, score, ritmo de meta (projeção e score na Etapa 3)

## Assets (§8)

- [x] Prompts versionados em `docs/assets-prompts/`
- [x] Texturas de cartão (metal, carbono, holográfico, black, laranja Focus, 4 gradientes), chip, reflexo
- [x] Ilustrações de estado vazio por tela e boas-vindas (estados vazios usam as poses do Fox; boas-vindas pelo Codex)
- [x] Capas das metas por tipo (Codex); ícones especiais de categoria ficaram de fora (opcionais; há 89 ícones na biblioteca)

## Fechamento da fase

- [x] Acessibilidade AA nos dois temas (contraste, foco, teclado)
- [x] Estados vazio / erro / carregamento em todas as telas
- [ ] README com screenshots nos dois temas (pendente: tirar no navegador do dono)
- [x] `typecheck`, `lint` e `build` verdes
- [x] Nenhum achado de revisão em aberto sem justificativa
- [x] Checagem final de segredos para repo público
- [x] `docs/RELATORIO-FASE-1.md`
