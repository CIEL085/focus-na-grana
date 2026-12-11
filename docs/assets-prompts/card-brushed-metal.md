# Textura de cartão — metal escovado (v1)

- **Data:** 2026-12-11
- **Saída:** `src/assets/cards/texture-brushed-metal.png` (PNG 1712×1080, proporção do cartão ISO 85,60 × 53,98 mm)
- **Uso:** face do `<CreditCard3D/>` com `texture: 'brushed-metal'`. Números, apelido, bandeira, chip e reflexo são desenhados
  por cima no código, então a textura **não** leva nenhum desses elementos.

## Prompt

A brushed stainless steel / titanium credit card surface, flat front view filling the entire frame edge to edge, landscape 1712x1080 (credit card aspect ratio). Fine horizontal brushed-metal grain, cool silver-gray tones (#9EA3A8 to #D7DADD), soft anisotropic highlight band across the upper third, subtle darker vignette at the edges.

Must look physical and premium, like a real card, but stay calm enough for dark (#111111) text to be readable on top
(the card number, name and brand are drawn on top by the app). No text, no numbers, no logos, no chip, no card brand
marks, no rounded corners, no border, no drop shadow, no background around the card: the texture fills 100% of the image.

## Referência

Mesma família visual de `src/assets/cards/texture-laranja-focus.png` (já aprovada).
