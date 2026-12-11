# Prompts das imagens (geradas pelo Codex)

Todas as imagens do Focus na Grana são geradas pelo Codex a partir destes prompts. Cada arquivo guarda o prompt exato
usado, a data e o destino. Se uma imagem for refeita, o prompt novo entra como nova versão no mesmo arquivo.

## Bíblia do estilo (vale para tudo)

- **Personagem:** Fox, uma raposa fofinha. Pelo laranja `#FF5722`, focinho, peito e ponta da cauda creme `#FFF3E6`,
  pontas das orelhas e "meias" das patas quase pretas `#1A1A1A`, olhos grandes e expressivos castanho-escuros com brilho.
- **Estilo:** 3D fofo / semi-flat (formas arredondadas, superfícies lisas, sem textura de pelo realista),
  iluminação suave de estúdio vinda de cima à esquerda, sombras internas leves. Nada de contorno grosso de cartoon.
- **Paleta:** laranja da marca (`#FF5722`, `#FF7A45`, `#E64A19`, `#FFB199`), creme, preto `#0A0A0A`. Sem outras cores
  fortes, exceto o objeto da pose (moeda dourada, lâmpada etc.).
- **Formato do mascote:** PNG 1024×1024, **fundo transparente**, personagem centralizado, ocupando ~80% da altura,
  pés na mesma linha de base em todas as poses. Sem sombra projetada no chão. Sem texto.
- **Legibilidade:** precisa funcionar sobre fundo `#0A0A0A` (tema escuro) e `#FAFAF9` (tema claro).

## Arquivos

| Prompt                                               | Saída                                          |
| ---------------------------------------------------- | ---------------------------------------------- |
| [mascot-idle.md](mascot-idle.md)                     | `src/assets/mascot/fox-idle.png`               |
| [mascot-wave.md](mascot-wave.md)                     | `src/assets/mascot/fox-wave.png`               |
| [mascot-happy.md](mascot-happy.md)                   | `src/assets/mascot/fox-happy.png`              |
| [mascot-celebrate.md](mascot-celebrate.md)           | `src/assets/mascot/fox-celebrate.png`          |
| [mascot-proud.md](mascot-proud.md)                   | `src/assets/mascot/fox-proud.png`              |
| [mascot-thinking.md](mascot-thinking.md)             | `src/assets/mascot/fox-thinking.png`           |
| [mascot-pointing.md](mascot-pointing.md)             | `src/assets/mascot/fox-pointing.png`           |
| [mascot-worried.md](mascot-worried.md)               | `src/assets/mascot/fox-worried.png`            |
| [mascot-alert.md](mascot-alert.md)                   | `src/assets/mascot/fox-alert.png`              |
| [mascot-sad.md](mascot-sad.md)                       | `src/assets/mascot/fox-sad.png`                |
| [mascot-sleeping.md](mascot-sleeping.md)             | `src/assets/mascot/fox-sleeping.png`           |
| [mascot-counting.md](mascot-counting.md)             | `src/assets/mascot/fox-counting.png`           |
| [mascot-investing.md](mascot-investing.md)           | `src/assets/mascot/fox-investing.png`          |
| [mascot-searching.md](mascot-searching.md)           | `src/assets/mascot/fox-searching.png`          |
| [mascot-avatar.md](mascot-avatar.md)                 | `src/assets/mascot/fox-avatar.png`             |
| [card-laranja-focus.md](card-laranja-focus.md)       | `src/assets/cards/texture-laranja-focus.png`   |
| [card-black.md](card-black.md)                       | `src/assets/cards/texture-black.png`           |
| [card-brushed-metal.md](card-brushed-metal.md)       | `src/assets/cards/texture-brushed-metal.png`   |
| [card-carbon.md](card-carbon.md)                     | `src/assets/cards/texture-carbon.png`          |
| [card-holographic.md](card-holographic.md)           | `src/assets/cards/texture-holographic.png`     |
| [card-gradient-ocean.md](card-gradient-ocean.md)     | `src/assets/cards/texture-gradient-ocean.png`  |
| [card-gradient-sunset.md](card-gradient-sunset.md)   | `src/assets/cards/texture-gradient-sunset.png` |
| [card-gradient-forest.md](card-gradient-forest.md)   | `src/assets/cards/texture-gradient-forest.png` |
| [card-gradient-violet.md](card-gradient-violet.md)   | `src/assets/cards/texture-gradient-violet.png` |
| [goal-cover-reserve.md](goal-cover-reserve.md)       | `src/assets/goals/cover-reserve.png`           |
| [goal-cover-trip.md](goal-cover-trip.md)             | `src/assets/goals/cover-trip.png`              |
| [goal-cover-purchase.md](goal-cover-purchase.md)     | `src/assets/goals/cover-purchase.png`          |
| [goal-cover-payoff.md](goal-cover-payoff.md)         | `src/assets/goals/cover-payoff.png`            |
| [goal-cover-investment.md](goal-cover-investment.md) | `src/assets/goals/cover-investment.png`        |
| [goal-cover-custom.md](goal-cover-custom.md)         | `src/assets/goals/cover-custom.png`            |
| [welcome.md](welcome.md)                             | `src/assets/illustrations/welcome.png`         |

## Pós-processamento

As 14 poses geradas em 2026-12-10 foram reenquadradas pelo orquestrador para o mesmo enquadramento da `fox-idle.png`
(personagem entre y=96 e y=929, pés na mesma linha, centralizado). O `fox-avatar.png` ocupa ~92% do quadro.
Nenhuma pose foi redesenhada: só escala e posição.

Lote de 2026-12-11 (texturas, capas de metas e boas-vindas, geradas pelo Codex): no app entram versões WebP
(texturas 1024 px, capas 1200 px, boas-vindas 1000 px). Os PNG originais ficam fora do Git, em `.originais/`, por
serem pesados (~37 MB). As texturas de Carbono, Oceano, Pôr do sol, Floresta e Violeta foram escurecidas no WebP
(10% a 34%) para o texto claro do cartão ter pelo menos 4,6:1 em 99,5% dos pontos; nada foi redesenhado.
