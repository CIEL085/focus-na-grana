# Relatório da Fase 1

Front-end completo com dados 100% fictícios: todas as telas navegáveis, CRUD no navegador, o Fox com 15 poses,
cartões 3D, temas Escuro/Claro/Sistema e layout do celular ao desktop. Os serviços já estão no formato do futuro
Supabase.

## Como revisar

Os PRs são empilhados: cada um parte do anterior. Faça o merge **nesta ordem**:

| PR                                                     | Etapa | O que entra                                                     |
| ------------------------------------------------------ | ----- | --------------------------------------------------------------- |
| [#3](https://github.com/CIEL085/focus-na-grana/pull/3) | 2     | Fox (mascote, balões, frases) e cartões 3D                      |
| [#4](https://github.com/CIEL085/focus-na-grana/pull/4) | 3     | Dashboard, motor do Fox, lançamentos, fixas, ganhos, carteira   |
| [#5](https://github.com/CIEL085/focus-na-grana/pull/5) | 4     | Projeção, investimentos, personalização, configurações, imagens |
| Etapas 5 e 6 (último PR)                               | 5–6   | Metas, dicas, correções das revisões e polimento                |

Para rodar: `npm install` e `npm run dev` (http://localhost:5173).

## Decisões tomadas

- **Cartão 3D:** ficou a versão Claude (escolha do dono). A versão do Codex e a página de comparação saíram.
- **Barra de limite:** mostra o limite **disponível**, com a cor mudando aos poucos pela paleta (verde → amarelo →
  laranja → vermelho) em relação ao limite total.
- **Fatura vencida** tem frase própria no Fox e não entra em "contas atrasadas" (bate com a tela de Fixas).
- **Mês passado** mostra o saldo realizado (receitas − despesas), sem "sobra prevista".
- **Projeção:** compra no crédito entra no mês de vencimento da fatura; aporte de meta para ao atingir o alvo.
- **Imagens do Codex** em WebP (~590 KB no total); os PNG originais ficam fora do Git (`.originais/`). As texturas
  escuras foram escurecidas um pouco para o texto do cartão manter contraste AA.
- **Sem dependência nova** além da lista do planejamento (reordenação com o `Reorder` do motion).

## Precisa da sua opinião

1. **Patrimônio e cartão:** hoje o patrimônio não desconta a fatura em aberto dos cartões (R$ 13.006,50 no seed).
   Descontar deixa o número mais conservador.
2. **"Fatura atual":** é a que fecha neste mês. Prefere que seja a próxima a vencer?
3. **Tema × textura do cartão:** os dois existem no cadastro; dá para simplificar para só a textura.
4. **Recorrências** são projetadas por 12 ocorrências. Serve?
5. **Dia de início do mês financeiro:** fica salvo, mas os cálculos usam o mês de calendário até a Fase 2.

## Revisões

- Etapas 2 e 3: revisão de código do Codex (25 achados) e revisão de negócio independente (8). Todos corrigidos com
  teste, menos a fórmula do patrimônio (item 1 acima).
- Etapas 4 e 5: o Codex estava sem crédito; duas revisões de código, uma de negócio e duas varreduras visuais foram
  feitas por agentes Opus. Foram 59 achados, cada um conferido por um revisor cético: 58 confirmados e corrigidos,
  1 refutado.
- Contraste medido no navegador em todas as telas, nos dois temas: nenhuma falha. Sem rolagem horizontal em 375 px.
- 513 testes, typecheck, lint e build verdes. Checagem de segredos no repositório inteiro: limpa.

## O que ficou de fora

- **Screenshots no README:** pendente (tirar no navegador, nos dois temas).
- **Giroscópio** no cartão 3D: opcional; precisa de permissão do sistema por gesto.
- **Ícones especiais de categoria:** opcionais; a biblioteca tem 89 ícones.
- **Revisão do Codex das Etapas 4 e 5:** dá para rodar agora que o crédito voltou.
