/**
 * Confere os JSON de `n8n/` (o que o orquestrador publica): em dia com o gerador, sem segredo, desativados e com
 * a cópia das libs dentro dos nós Code.
 */
import { describe, expect, it } from 'vitest';

import { CREDENTIALS, libSource, renderWorkflows, SUPABASE_URL_PLACEHOLDER } from '../../scripts/n8n-gerar.mjs';

interface N8nNode {
  name: string;
  type: string;
  credentials?: Record<string, { id: string | null; name: string }>;
  parameters: { jsCode?: string; url?: string };
}
interface N8nWorkflow {
  name: string;
  active: boolean;
  nodes: N8nNode[];
  connections: Record<string, { main: { node: string }[][] }>;
  settings: Record<string, unknown>;
}

const raw = import.meta.glob<string>('../../n8n/*.json', { query: '?raw', import: 'default', eager: true });
const files = Object.fromEntries(Object.entries(raw).map(([path, text]) => [path.split('/').pop() ?? path, text]));
const parsed = Object.entries(files).map(([file, text]) => ({ file, text, wf: JSON.parse(text) as N8nWorkflow }));

const LIBS_BY_NODE: Record<string, string[]> = {
  'Quem está na hora': ['schedule.mjs'],
  'Montar mensagens': ['messages.mjs'],
  'Quem ligou as dicas': ['schedule.mjs'],
  'Montar pedido': ['messages.mjs'],
  'Validar dicas': ['messages.mjs'],
  'Ler extrato': ['statement.mjs'],
  'Calcular rendimento': ['yield.mjs'],
};

describe('workflows do N8N', () => {
  it('são os 4 esperados', () => {
    expect(parsed.map((p) => p.wf.name).sort()).toEqual([
      'Focus na Grana — Alertas de vencimento',
      'Focus na Grana — Dicas do Fox por IA',
      'Focus na Grana — Importação de extrato',
      'Focus na Grana — Rentabilidade',
    ]);
  });

  it('estão em dia com `node scripts/n8n-gerar.mjs`', async () => {
    const rendered = await renderWorkflows();
    expect(Object.keys(files).sort()).toEqual(Object.keys(rendered).sort());
    for (const [file, text] of Object.entries(rendered)) expect(files[file], file).toBe(text);
  });

  describe.each(parsed)('$wf.name', ({ text, wf }) => {
    it('nasce desativado e com fuso de São Paulo', () => {
      expect(wf.active).toBe(false);
      expect(wf.settings).toMatchObject({ timezone: 'America/Sao_Paulo' });
    });

    it('não tem credencial, URL real nem segredo: só nomes de credencial como marcador', () => {
      const allowedNames = new Set(Object.values(CREDENTIALS));
      for (const n of wf.nodes) {
        for (const c of Object.values(n.credentials ?? {})) {
          expect(c.id, `${n.name}: id de credencial`).toBeNull();
          expect(allowedNames.has(c.name), `${n.name}: ${c.name}`).toBe(true);
        }
      }
      const urls = [...text.matchAll(/https?:\/\/[^\s"'\\)]+/g)].map((m) => m[0]);
      for (const url of urls) {
        expect(url, url).toMatch(/^https:\/\/(api\.anthropic\.com\/v1\/messages|api\.bcb\.gov\.br\/dados\/serie\/)/);
      }
      expect(text).not.toMatch(
        /eyJ[A-Za-z0-9_-]{10,}|sk-ant-|supabase\.co|@(?!exemplo\.com)[a-z0-9-]+\.[a-z]{2,}|\bbot\d+:/i,
      );
      const configured = wf.nodes.find((n) => n.name === 'Configuração');
      expect(JSON.stringify(configured)).toContain(SUPABASE_URL_PLACEHOLDER);
    });

    it('as conexões e os `$("Nó")` das expressões apontam para nós que existem', () => {
      const names = new Set(wf.nodes.map((n) => n.name));
      for (const [from, { main }] of Object.entries(wf.connections)) {
        expect(names.has(from), from).toBe(true);
        for (const target of main.flat()) expect(names.has(target.node), `${from} -> ${target.node}`).toBe(true);
      }
      for (const m of text.matchAll(/\$\('([^']+)'\)/g)) expect(names.has(m[1] ?? ''), `$('${m[1]}')`).toBe(true);
      expect(new Set(wf.nodes.map((n) => n.name)).size).toBe(wf.nodes.length);
    });

    it('os nós Code carregam a cópia exata das libs (sem `export`)', () => {
      for (const n of wf.nodes.filter((x) => x.type === 'n8n-nodes-base.code')) {
        const libs = LIBS_BY_NODE[n.name];
        expect(libs, `lib do nó ${n.name}`).toBeDefined();
        for (const lib of libs ?? []) {
          expect(n.parameters.jsCode, `${n.name} <- ${lib}`).toContain(libSource(lib));
        }
        expect(n.parameters.jsCode).not.toMatch(/^export /m);
        expect(n.parameters.jsCode).not.toMatch(/^import /m);
      }
    });
  });
});
