/**
 * Testes das funções puras que os workflows do N8N usam (n8n/lib/*.mjs). Todas as amostras são fictícias.
 */
import { describe, expect, it } from 'vitest';

import { fakeBuffer } from './fake-buffer';

import { buildDueMessage, buildTipsRequest, validateTips } from '../../n8n/lib/messages.mjs';
import { addDays, isAlertWindow, isoWeekKey, localParts } from '../../n8n/lib/schedule.mjs';
import {
  decodeText,
  parseAmountCents,
  parseDate,
  parseOfx,
  parseStatement,
  parseStatementCsv,
  StatementError,
} from '../../n8n/lib/statement.mjs';
import { dailyYield, parseBcbRate, planYieldUpdates } from '../../n8n/lib/yield.mjs';

describe('parseAmountCents', () => {
  it.each([
    ['1.234,56', 123456],
    ['-1.234,56', -123456],
    ['R$ 1.234,56', 123456],
    ['1234,56', 123456],
    ['12.34', 1234],
    ['-12.34', -1234],
    ['0.5', 50],
    ['1.234', 123400],
    ['1,234.56', 123456],
    ['(10,00)', -1000],
    ['10,00-', -1000],
    ['10,00 D', -1000],
    ['10,00 C', 1000],
    ['5', 500],
    ['0,005', 1],
  ])('%s -> %d centavos', (raw, cents) => {
    expect(parseAmountCents(raw)).toBe(cents);
  });

  it.each(['', 'abc', 'R$', '--', '12a34'])('%j não é valor', (raw) => {
    expect(parseAmountCents(raw)).toBeNull();
  });
});

describe('parseDate', () => {
  it.each([
    ['15/01/2026', '2026-01-15'],
    ['15-01-2026', '2026-01-15'],
    ['15.01.2026', '2026-01-15'],
    ['15/01/26', '2026-01-15'],
    ['2026-01-15', '2026-01-15'],
    ['2026-01-15T10:00:00Z', '2026-01-15'],
    ['15/01/2026 10:30', '2026-01-15'],
  ])('%s -> %s', (raw, iso) => {
    expect(parseDate(raw)).toBe(iso);
  });

  it.each(['31/02/2026', '32/01/2026', '15/13/2026', 'ontem', '', '15/01'])('%j é inválida', (raw) => {
    expect(parseDate(raw)).toBeNull();
  });
});

describe('parseStatementCsv', () => {
  it('lê o formato com vírgula e valor com ponto decimal (estilo banco digital)', () => {
    const csv = [
      'Data,Valor,Identificador,Descrição',
      '2026-12-01,-45.90,id-001,Mercado Exemplo',
      '2026-12-02,2500.00,id-002,Salário Empresa Fictícia',
      '2026-12-03,-12.00,id-003,"Padaria, do Zé"',
    ].join('\n');
    expect(parseStatementCsv(csv).rows).toEqual([
      { date: '2026-12-01', description: 'Mercado Exemplo', amount: -4590, externalId: 'id-001' },
      { date: '2026-12-02', description: 'Salário Empresa Fictícia', amount: 250000, externalId: 'id-002' },
      { date: '2026-12-03', description: 'Padaria, do Zé', amount: -1200, externalId: 'id-003' },
    ]);
  });

  it('lê ponto e vírgula, data dd/mm/aaaa, valor com vírgula decimal e linhas de cabeçalho do banco', () => {
    const csv = [
      'Extrato Conta Corrente',
      'Conta;123456',
      'Período;01/12/2026 a 31/12/2026',
      '',
      'Data Lançamento;Histórico;Descrição;Valor;Saldo',
      '01/12/2026;Pix enviado;Fulano de Tal;-1.234,56;5.000,00',
      '02/12/2026;Pix recebido;Beltrana;300,00;5.300,00',
      '03/12/2026;SALDO DO DIA;;;5.300,00',
    ].join('\r\n');
    const { rows, skipped } = parseStatementCsv(csv);
    expect(rows).toEqual([
      { date: '2026-12-01', description: 'Pix enviado - Fulano de Tal', amount: -123456, externalId: undefined },
      { date: '2026-12-02', description: 'Pix recebido - Beltrana', amount: 30000, externalId: undefined },
    ]);
    expect(skipped).toBe(1);
  });

  it('lê colunas separadas de débito e crédito', () => {
    const csv = [
      'Data;Lançamento;Débito;Crédito',
      '05/12/2026;Conta de luz;150,00;',
      '06/12/2026;Depósito;;1.000,00',
      '07/12/2026;Estorno;-20,00;',
    ].join('\n');
    expect(parseStatementCsv(csv).rows.map((r) => r.amount)).toEqual([-15000, 100000, -2000]);
  });

  it('usa a coluna de tipo quando o valor vem sempre positivo', () => {
    const csv = [
      'Data;Tipo;Descrição;Valor',
      '05/12/2026;Débito;Cinema;40,00',
      '06/12/2026;Crédito;Reembolso;40,00',
    ].join('\n');
    expect(parseStatementCsv(csv).rows.map((r) => r.amount)).toEqual([-4000, 4000]);
  });

  it('aceita aspas com quebra de linha e BOM', () => {
    const csv = '\uFEFFData;Descrição;Valor\n01/12/2026;"Linha 1\nLinha 2";-1,00';
    expect(parseStatementCsv(csv).rows[0]?.description).toBe('Linha 1 Linha 2');
  });

  it('ignora linhas sem data ou sem valor e conta como puladas', () => {
    const csv = 'Data;Descrição;Valor\nlixo;x;1,00\n01/12/2026;ok;2,00\n02/12/2026;sem valor;';
    const { rows, skipped } = parseStatementCsv(csv);
    expect(rows).toHaveLength(1);
    expect(skipped).toBe(2);
  });

  it('dá mensagem amigável quando não reconhece o formato', () => {
    expect(() => parseStatementCsv('a;b\n1;2')).toThrow(StatementError);
    expect(() => parseStatementCsv('a;b\n1;2')).toThrow(/colunas de data e valor/);
    expect(() => parseStatementCsv('Data;Valor\n')).toThrow(/nenhum lançamento/);
  });

  it('recusa extrato com mais de 5000 linhas', () => {
    const lines = Array.from({ length: 5001 }, (_, i) => `01/12/2026;item ${i};-1,00`);
    expect(() => parseStatementCsv(['Data;Descrição;Valor', ...lines].join('\n'))).toThrow(/mais de 5000/);
  });
});

describe('parseOfx', () => {
  const sgml = `OFXHEADER:100
DATA:OFXSGML
VERSION:102
CHARSET:1252

<OFX>
<BANKMSGSRSV1><STMTTRNRS><STMTRS>
<BANKTRANLIST>
<STMTTRN>
<TRNTYPE>DEBIT
<DTPOSTED>20261201120000[-3:BRT]
<TRNAMT>-45.90
<FITID>202612010001
<MEMO>COMPRA MERCADO EXEMPLO
</STMTTRN>
<STMTTRN>
<TRNTYPE>CREDIT
<DTPOSTED>20261202
<TRNAMT>2500,00
<FITID>202612020001
<NAME>SALARIO &amp; BONUS
</STMTTRN>
</BANKTRANLIST>
</STMTRS></STMTTRNRS></BANKMSGSRSV1>
</OFX>`;

  it('lê OFX 1.x (SGML, tags sem fechamento)', () => {
    expect(parseOfx(sgml).rows).toEqual([
      { date: '2026-12-01', description: 'COMPRA MERCADO EXEMPLO', amount: -4590, externalId: '202612010001' },
      { date: '2026-12-02', description: 'SALARIO & BONUS', amount: 250000, externalId: '202612020001' },
    ]);
  });

  it('lê OFX 2.x (XML com tags fechadas)', () => {
    const xml = `<?xml version="1.0"?><OFX><CREDITCARDMSGSRSV1><CCSTMTTRNRS><CCSTMTRS><BANKTRANLIST>
<STMTTRN><TRNTYPE>DEBIT</TRNTYPE><DTPOSTED>20261210</DTPOSTED><TRNAMT>-99.99</TRNAMT><FITID>X1</FITID><MEMO>Loja Exemplo</MEMO></STMTTRN>
</BANKTRANLIST></CCSTMTRS></CCSTMTTRNRS></CREDITCARDMSGSRSV1></OFX>`;
    expect(parseOfx(xml).rows).toEqual([
      { date: '2026-12-10', description: 'Loja Exemplo', amount: -9999, externalId: 'X1' },
    ]);
  });

  it('erra com mensagem amigável quando não há lançamentos', () => {
    expect(() => parseOfx('<OFX></OFX>')).toThrow(/Não encontrei lançamentos/);
  });
});

describe('parseStatement e decodeText', () => {
  it('escolhe o leitor pelo conteúdo, mesmo com o tipo errado', () => {
    const ofx = '<STMTTRN><DTPOSTED>20261201<TRNAMT>-1.00<FITID>1<MEMO>x</STMTTRN>';
    expect(parseStatement('csv', ofx).rows).toHaveLength(1);
    expect(parseStatement('csv', 'Data;Valor\n01/12/2026;1,00').rows).toHaveLength(1);
  });

  it('lê UTF-8 e, se não for válido, latin1 (Windows-1252)', () => {
    expect(decodeText(fakeBuffer('\uFEFFAção'))).toBe('Ação');
    expect(decodeText(fakeBuffer('Ação', 'latin1'))).toBe('Ação');
  });
});

describe('horários por fuso', () => {
  const noon = new Date('2026-12-17T11:00:00Z'); // 08:00 em São Paulo (UTC-3), 06:00 em Manaus... (UTC-4: 07:00)

  it('localParts devolve data e hora locais', () => {
    expect(localParts(noon, 'America/Sao_Paulo')).toEqual({ date: '2026-12-17', hour: 8 });
    expect(localParts(noon, 'America/Manaus')).toEqual({ date: '2026-12-17', hour: 7 });
    expect(localParts(new Date('2026-12-17T02:30:00Z'), 'America/Sao_Paulo')).toEqual({ date: '2026-12-16', hour: 23 });
  });

  it('fuso inválido ou vazio cai em São Paulo', () => {
    expect(localParts(noon, 'Marte/Olympus')).toEqual({ date: '2026-12-17', hour: 8 });
    expect(localParts(noon, null)).toEqual({ date: '2026-12-17', hour: 8 });
  });

  it('isAlertWindow: da hora configurada até 3 horas depois, no mesmo dia', () => {
    const at = (iso: string) => new Date(iso);
    expect(isAlertWindow(at('2026-12-17T10:59:00Z'), 'America/Sao_Paulo', 8)).toBe(false); // 07:59
    expect(isAlertWindow(at('2026-12-17T11:00:00Z'), 'America/Sao_Paulo', 8)).toBe(true); // 08:00
    expect(isAlertWindow(at('2026-12-17T14:59:00Z'), 'America/Sao_Paulo', 8)).toBe(true); // 11:59
    expect(isAlertWindow(at('2026-12-17T15:00:00Z'), 'America/Sao_Paulo', 8)).toBe(false); // 12:00
    // O mesmo instante é horário diferente em outro fuso.
    expect(isAlertWindow(at('2026-12-17T11:00:00Z'), 'America/Manaus', 8)).toBe(false); // 07:00
  });

  it('isAlertWindow limita a janela às 23h', () => {
    expect(isAlertWindow(new Date('2026-12-18T02:30:00Z'), 'America/Sao_Paulo', 22)).toBe(true); // 23:30, hora 23
    expect(isAlertWindow(new Date('2026-12-18T03:30:00Z'), 'America/Sao_Paulo', 22)).toBe(false); // 00:30 do dia seguinte
  });

  it('addDays e isoWeekKey', () => {
    expect(addDays('2026-12-17', -29)).toBe('2026-11-18');
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
    expect(isoWeekKey('2026-12-17')).toBe('2026-W51');
    expect(isoWeekKey('2026-01-01')).toBe('2026-W01');
    expect(isoWeekKey('2027-01-01')).toBe('2026-W53');
    expect(isoWeekKey('2024-12-30')).toBe('2025-W01');
  });
});

describe('rentabilidade', () => {
  it('parseBcbRate lê a resposta da API do Banco Central', () => {
    expect(parseBcbRate([{ data: '15/12/2026', valor: '0.055131' }])).toEqual({
      date: '2026-12-15',
      dailyPct: 0.055131,
    });
    expect(parseBcbRate([{ data: '15/12/2026', valor: '0,055131' }]).dailyPct).toBe(0.055131);
  });

  it.each([
    [[]],
    [null],
    [[{ data: '2026-12-15', valor: '0.05' }]],
    [[{ data: '15/12/2026', valor: 'x' }]],
    [[{ data: '15/12/2026', valor: '0' }]],
  ])('parseBcbRate recusa resposta estranha %j', (payload) => {
    expect(() => parseBcbRate(payload)).toThrow(/Banco Central/);
  });

  it('dailyYield aplica a taxa diária × % do indexador, arredondando ao centavo', () => {
    expect(dailyYield(100_000, 0.055131, 100)).toBe(100_055); // R$ 1.000,00 -> R$ 1.000,55
    expect(dailyYield(100_000, 0.055131, 110)).toBe(100_061); // 110% do CDI
    expect(dailyYield(100_000, 0.055131, 50)).toBe(100_028);
    expect(dailyYield(0, 0.055131, 100)).toBe(0);
  });

  it('planYieldUpdates rende uma vez por data de taxa (idempotente) e respeita o indexador', () => {
    const rates = {
      cdi: { date: '2026-12-15', dailyPct: 0.055131 },
      selic: { date: '2026-12-15', dailyPct: 0.055131 },
    };
    const investments = [
      { id: 'a', current_amount: 100_000, yield_index: 'cdi', yield_rate: 100, yield_updated_at: null },
      { id: 'b', current_amount: 200_000, yield_index: 'selic', yield_rate: '100.00', yield_updated_at: '2026-12-14' },
      { id: 'c', current_amount: 300_000, yield_index: 'cdi', yield_rate: 100, yield_updated_at: '2026-12-15' },
      { id: 'd', current_amount: 400_000, yield_index: 'ipca', yield_rate: 100, yield_updated_at: null },
    ];
    const updates = planYieldUpdates(investments, rates);
    expect(updates).toEqual([
      { id: 'a', current_amount: 100_055, date: '2026-12-15' },
      { id: 'b', current_amount: 200_110, date: '2026-12-15' },
    ]);
    // Aplicar de novo com `yield_updated_at` atualizado não gera nada.
    const again = planYieldUpdates(
      investments.map((i) => ({ ...i, yield_updated_at: '2026-12-15' })),
      rates,
    );
    expect(again).toEqual([]);
  });
});

describe('mensagens', () => {
  it('buildDueMessage lista os itens com o prazo em português', () => {
    const { title, body } = buildDueMessage({
      count: 3,
      total: 250_000,
      items: [
        { label: 'Fatura Cartão Exemplo', due_date: '2026-12-15', amount: 120_000, days_left: -2 },
        { label: 'Aluguel', due_date: '2026-12-17', amount: 100_000, days_left: 0 },
        { label: 'Internet', due_date: '2026-12-18', amount: 30_000, days_left: 1 },
      ],
    });
    expect(title).toBe('Fox: 3 contas pedindo atenção');
    expect(body).toContain('atrasou há 2 dias');
    expect(body).toContain('Aluguel: vence hoje (17/12)');
    expect(body).toContain('Internet: vence amanhã (18/12)');
    expect(body).toMatch(/Total: R\$\s2\.500,00/);
  });

  it('buildDueMessage no singular', () => {
    const { title } = buildDueMessage({
      count: 1,
      total: 100,
      items: [{ label: 'x', due_date: '2026-12-20', amount: 100, days_left: 3 }],
    });
    expect(title).toBe('Fox: 1 conta pedindo atenção');
  });

  it('buildTipsRequest manda só totais por categoria, em reais', () => {
    const request = buildTipsRequest({
      from: '2026-11-18',
      to: '2026-12-17',
      income_total: 500_000,
      expense_total: 200_000,
      categories: [
        { name: 'Mercado', kind: 'expense', total: 150_000 },
        { name: 'Lazer', kind: 'expense', total: 50_000 },
        { name: 'Salário', kind: 'income', total: 500_000 },
      ],
    });
    expect(request.model).toBe('claude-haiku-5-5');
    expect(request.messages).toHaveLength(1);
    const sent = JSON.parse(request.messages[0]?.content ?? '{}') as {
      despesas_total_reais: number;
      categorias: { nome: string; total_reais: number; percentual_das_despesas?: number }[];
    };
    expect(sent.despesas_total_reais).toBe(2000);
    expect(sent.categorias[0]).toEqual({
      nome: 'Mercado',
      tipo: 'despesa',
      total_reais: 1500,
      percentual_das_despesas: 75,
    });
    expect(Object.keys(sent).sort()).toEqual(['categorias', 'despesas_total_reais', 'periodo', 'receitas_total_reais']);
    expect(request.system).toMatch(/não dê conselho de investimento/);
  });

  describe('validateTips', () => {
    const tip = (title: string, body: string, mood = 'happy') => ({ title, body, mood });
    const reply = (tips: unknown[]) => JSON.stringify({ tips });

    it('aceita 3 a 5 dicas e limita a 5', () => {
      const six = Array.from({ length: 6 }, (_, i) => tip(`Dica ${i}`, 'Gaste um pouco menos em Lazer este mês.'));
      const result = validateTips(reply(six));
      expect(result.ok && result.tips).toHaveLength(5);
    });

    it('aceita JSON dentro de cerca de código e troca mood desconhecido por null', () => {
      const text = '```json\n' + reply([tip('A', 'a'), tip('B', 'b'), tip('C', 'c', 'dancando')]) + '\n```';
      const result = validateTips(text);
      expect(result.ok && result.tips.map((t) => t.mood)).toEqual(['happy', 'happy', null]);
    });

    it('descarta dica com link, tag ou cara de conselho de investimento', () => {
      const result = validateTips(
        reply([
          tip('Ok 1', 'Mercado pesou 40% das despesas.'),
          tip('Ok 2', 'Lazer subiu este mês.'),
          tip('Ok 3', 'Transporte está estável.'),
          tip('Link', 'Veja em https://exemplo.com'),
          tip('Conselho', 'Compre ações da empresa X agora.'),
          tip('Tag', '<script>x</script>'),
        ]),
      );
      expect(result.ok && result.tips.map((t) => t.title)).toEqual(['Ok 1', 'Ok 2', 'Ok 3']);
    });

    it.each([
      ['texto solto', 'não é json'],
      ['sem lista', '{"dicas":[]}'],
      ['poucas dicas', reply([tip('A', 'a'), tip('B', 'b')])],
      ['dica grande demais', reply([tip('A', 'a'), tip('B', 'b'), tip('C', 'x'.repeat(401))])],
    ])('recusa: %s', (_label, text) => {
      expect(validateTips(text).ok).toBe(false);
    });

    it('recusa entrada vazia', () => {
      expect(validateTips(undefined).ok).toBe(false);
    });
  });
});
