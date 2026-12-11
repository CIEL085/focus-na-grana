import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { Button } from './Button';

function renderLinkButton(props: { disabled?: boolean; loading?: boolean }): string {
  return renderToStaticMarkup(
    createElement(Button, { asChild: true, ...props }, createElement('a', { href: '/' }, 'Ir')),
  );
}

describe('Button asChild', () => {
  it('desabilitado: o link vira aria-disabled e sai da ordem do Tab', () => {
    const html = renderLinkButton({ disabled: true });
    expect(html).toContain('aria-disabled="true"');
    expect(html).toContain('tabindex="-1"');
  });

  it('carregando: marca aria-busy e também fica inativo', () => {
    const html = renderLinkButton({ loading: true });
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain('aria-disabled="true"');
  });

  it('ativo: não marca nada', () => {
    const html = renderLinkButton({});
    expect(html).not.toContain('aria-disabled=');
    expect(html).not.toContain('aria-busy=');
    expect(html).not.toContain('tabindex=');
  });
});
