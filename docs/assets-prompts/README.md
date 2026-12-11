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

| Prompt                                         | Saída                                        |
| ---------------------------------------------- | -------------------------------------------- |
| [mascot-idle.md](mascot-idle.md)               | `src/assets/mascot/fox-idle.png`             |
| [card-laranja-focus.md](card-laranja-focus.md) | `src/assets/cards/texture-laranja-focus.png` |
