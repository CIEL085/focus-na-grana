import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { ProjectionTable } from './Charts';

describe('ProjectionTable', () => {
  it('dá ao leitor de tela o saldo previsto de cada mês', () => {
    const html = renderToStaticMarkup(
      createElement(ProjectionTable, {
        points: [
          { month: '2026-12', income: 0, expenses: 0, balance: 100_000 },
          { month: '2027-01', income: 0, expenses: 0, balance: -5_000 },
        ],
      }),
    ).replaceAll(String.fromCharCode(160), ' ');
    expect(html).toContain('<caption>Saldo previsto por mês</caption>');
    expect(html).toContain('<th scope="row">dezembro de 2026</th><td>R$ 1.000,00</td>');
    expect(html).toContain('<th scope="row">janeiro de 2027</th><td>-R$ 50,00</td>');
  });
});
