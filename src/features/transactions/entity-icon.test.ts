import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { EntityIcon } from './EntityIcon';

const render = (icon: string) => renderToStaticMarkup(createElement(EntityIcon, { icon, color: '#14B8A6' }));

describe('EntityIcon', () => {
  it('mostra os ícones escolhidos em Personalizar (lista única de category-icons)', () => {
    expect(render('Dumbbell')).toContain('lucide-dumbbell');
    expect(render('PawPrint')).toContain('lucide-paw-print');
  });

  it('continua mostrando os ícones das contas e o genérico para nome desconhecido', () => {
    for (const [name, css] of [
      ['Landmark', 'lucide-landmark'],
      ['PiggyBank', 'lucide-piggy-bank'],
      ['Wallet', 'lucide-wallet'],
      ['Smartphone', 'lucide-smartphone'],
      ['Banknote', 'lucide-banknote'],
    ] as const) {
      expect(render(name)).toContain(css);
    }
    expect(render('NaoExiste')).toContain('lucide-circle-dot');
  });
});
