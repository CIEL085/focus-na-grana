// Leitura de extrato (CSV e OFX) -> linhas normalizadas { date, description, amount, externalId }.
// `amount` em CENTAVOS, com sinal (negativo = saída). Funções puras: sem import, sem I/O.
//
// ATENÇÃO: o nó "Ler extrato" do workflow de importação carrega uma CÓPIA deste arquivo (sem os `export`),
// montada por `node scripts/n8n-gerar.mjs`. Mudou aqui? Rode o gerador e commite os JSON (o teste acusa se esquecer).

const MAX_ROWS = 5000;

export class StatementError extends Error {
  constructor(message) {
    super(message);
    this.name = 'StatementError';
  }
}

/** Bytes -> texto. UTF-8; se o arquivo não for UTF-8 válido (bancos antigos usam Windows-1252), lê como latin1. */
export function decodeText(buffer) {
  let text = buffer.toString('utf8');
  if (text.includes('�')) text = buffer.toString('latin1');
  return text.replace(/^﻿/, '');
}

const clean = (s) =>
  String(s ?? '')
    .replace(/\s+/g, ' ')
    .trim();
const norm = (s) =>
  clean(s)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/** Data em vários formatos (dd/mm/aaaa, dd-mm-aaaa, dd.mm.aaaa, dd/mm/aa, aaaa-mm-dd, aaaa/mm/dd) -> 'AAAA-MM-DD' ou null. */
export function parseDate(raw) {
  const s = clean(raw);
  let y, m, d;
  let match = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:\D.*)?$/);
  if (match) [, y, m, d] = match;
  else if ((match = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})(?:\D.*)?$/))) {
    [, d, m, y] = match;
    if (y.length === 2) y = `20${y}`;
  } else return null;
  const year = Number(y);
  const month = Number(m);
  const day = Number(d);
  const real = new Date(Date.UTC(year, month - 1, day));
  if (real.getUTCFullYear() !== year || real.getUTCMonth() !== month - 1 || real.getUTCDate() !== day) return null;
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * Valor em texto -> centavos inteiros com sinal, ou null se não for um valor.
 * Aceita: 1.234,56 | -1.234,56 | R$ 1.234,56 | 1234,56 | 12.34 | (1.234,56) | 1.234,56- | 1.234,56 D | 1.234,56 C | 1,234.56
 * Sem float: separa parte inteira e decimal no texto.
 */
export function parseAmountCents(raw) {
  let s = clean(raw);
  if (!s) return null;
  let negative = false;
  if (/^\(.*\)$/.test(s)) {
    negative = true;
    s = s.slice(1, -1);
  }
  s = s.replace(/R\$|\s/g, '').replace(/−/g, '-');
  const suffix = s.match(/[DCdc]$/);
  if (suffix) {
    if (suffix[0].toUpperCase() === 'D') negative = true;
    s = s.slice(0, -1);
  }
  if (s.endsWith('-')) {
    negative = true;
    s = s.slice(0, -1);
  }
  if (s.startsWith('-')) {
    negative = true;
    s = s.slice(1);
  } else if (s.startsWith('+')) s = s.slice(1);
  if (!/^[0-9][0-9.,]*$/.test(s)) return null;

  const lastDot = s.lastIndexOf('.');
  const lastComma = s.lastIndexOf(',');
  let decimalAt = -1;
  if (lastDot >= 0 && lastComma >= 0) decimalAt = Math.max(lastDot, lastComma);
  else if (lastComma >= 0) decimalAt = s.indexOf(',') === lastComma ? lastComma : -1;
  else if (lastDot >= 0 && s.indexOf('.') === lastDot) {
    // "1.234" é milhar no padrão brasileiro; "12.34" e "0.123" são decimais.
    decimalAt = /^[1-9]\d{0,2}\.\d{3}$/.test(s) ? -1 : lastDot;
  }
  const intPart = (decimalAt >= 0 ? s.slice(0, decimalAt) : s).replace(/[.,]/g, '');
  const frac = decimalAt >= 0 ? s.slice(decimalAt + 1) : '';
  if (!/^\d*$/.test(frac) || (intPart === '' && frac === '')) return null;
  let cents = Number(intPart || '0') * 100 + Number(frac.padEnd(2, '0').slice(0, 2));
  if (frac.length > 2 && frac[2] >= '5') cents += 1;
  if (!Number.isSafeInteger(cents)) return null;
  return negative ? -cents : cents;
}

// ------------------------------------------------------------------------------------------------ CSV

function countOutsideQuotes(line, ch) {
  let quoted = false;
  let n = 0;
  for (const c of line) {
    if (c === '"') quoted = !quoted;
    else if (c === ch && !quoted) n += 1;
  }
  return n;
}

/** Escolhe o separador pelo que se repete igual nas primeiras linhas: ';' (padrão BR), ',' ou tab. */
export function detectDelimiter(text) {
  const lines = text
    .split(/\r?\n/)
    .filter((l) => l.trim() !== '')
    .slice(0, 25);
  let best = ';';
  let bestScore = -1;
  for (const candidate of [';', ',', '\t']) {
    const counts = lines.map((l) => countOutsideQuotes(l, candidate)).filter((n) => n > 0);
    const freq = new Map();
    for (const n of counts) freq.set(n, (freq.get(n) ?? 0) + 1);
    const score = Math.max(0, ...freq.values());
    if (score > bestScore) {
      best = candidate;
      bestScore = score;
    }
  }
  return best;
}

/** Texto CSV -> matriz de células (aspas, "" escapado e quebra de linha dentro de aspas). */
export function splitCsv(text, delimiter) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) {
      if (ch !== '"') field += ch;
      else if (text[i + 1] === '"') {
        field += '"';
        i += 1;
      } else quoted = false;
    } else if (ch === '"' && field === '') quoted = true;
    else if (ch === delimiter) {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += ch;
  }
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

function classifyHeader(cell) {
  const h = norm(cell);
  if (!h) return null;
  if (/^(identificador|id|fitid|id da transacao|codigo da transacao)$/.test(h)) return 'id';
  if (/^(data|date)\b/.test(h) && !/vencimento|saldo/.test(h)) return 'date';
  if (/^(tipo|natureza|d c|dc|operacao)\b/.test(h)) return 'type';
  if (/deb|saida/.test(h)) return 'debit';
  if (/cred|entrada/.test(h)) return 'credit';
  if (/^(valor|amount|quantia)\b/.test(h)) return 'amount';
  if (/^(descricao|historico|lancamento|description|detalhes|estabelecimento|memo|titulo|title|beneficiario)\b/.test(h))
    return 'description';
  return null;
}

function findHeader(rows) {
  for (let i = 0; i < Math.min(rows.length, 40); i += 1) {
    const kinds = rows[i].map(classifyHeader);
    if (
      kinds.includes('date') &&
      (kinds.includes('amount') ||
        (kinds.includes('debit') && kinds.includes('credit')) ||
        kinds.includes('debit') ||
        kinds.includes('credit'))
    )
      return { index: i, kinds };
  }
  return null;
}

const SKIP_DESCRIPTION = /^(saldo|total)\b/i;

/** CSV de banco brasileiro -> { rows, skipped }. Lança StatementError com mensagem amigável. */
export function parseStatementCsv(text) {
  const body = text.replace(/^﻿/, '');
  const rows = splitCsv(body, detectDelimiter(body));
  const header = findHeader(rows);
  if (!header) {
    throw new StatementError(
      'Não encontrei as colunas de data e valor. Confira se é o extrato em CSV do banco, com a linha de títulos.',
    );
  }
  const col = (kind) => header.kinds.flatMap((k, i) => (k === kind ? [i] : []));
  const [dateCol] = col('date');
  const [amountCol] = col('amount');
  const [debitCol] = col('debit');
  const [creditCol] = col('credit');
  const [typeCol] = col('type');
  const [idCol] = col('id');
  const descCols = col('description');

  const out = [];
  let skipped = 0;
  for (const cells of rows.slice(header.index + 1)) {
    const date = parseDate(cells[dateCol] ?? '');
    let amount = null;
    if (amountCol !== undefined) amount = parseAmountCents(cells[amountCol] ?? '');
    if (amount === null && (debitCol !== undefined || creditCol !== undefined)) {
      const debit = debitCol === undefined ? null : parseAmountCents(cells[debitCol] ?? '');
      const credit = creditCol === undefined ? null : parseAmountCents(cells[creditCol] ?? '');
      if (debit) amount = -Math.abs(debit);
      else if (credit) amount = Math.abs(credit);
    } else if (amount !== null && typeCol !== undefined) {
      const t = norm(cells[typeCol] ?? '');
      if (/^(d|deb|debito|saida|despesa)/.test(t)) amount = -Math.abs(amount);
      else if (/^(c|cred|credito|entrada|receita)/.test(t)) amount = Math.abs(amount);
    }
    const parts = [];
    for (const i of descCols) {
      const piece = clean(cells[i]);
      if (piece && !parts.includes(piece)) parts.push(piece);
    }
    const description = parts.join(' - ').slice(0, 200);
    if (date === null || amount === null || amount === 0 || SKIP_DESCRIPTION.test(description)) {
      skipped += 1;
      continue;
    }
    const externalId = idCol === undefined ? undefined : clean(cells[idCol]).slice(0, 100) || undefined;
    out.push({ date, description: description || 'Sem descrição', amount, externalId });
  }
  if (out.length === 0)
    throw new StatementError('Não achei nenhum lançamento nesse arquivo. Ele está vazio ou no formato errado?');
  if (out.length > MAX_ROWS)
    throw new StatementError(`O arquivo tem mais de ${MAX_ROWS} lançamentos. Envie um período menor.`);
  return { rows: out, skipped };
}

// ------------------------------------------------------------------------------------------------ OFX

const decodeEntities = (s) =>
  s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');

/** OFX 1.x (SGML, tags sem fechamento) e 2.x (XML) -> { rows, skipped }. Lança StatementError. */
export function parseOfx(text) {
  const blocks = text.split(/<STMTTRN>/i).slice(1);
  if (blocks.length === 0) throw new StatementError('Não encontrei lançamentos neste arquivo OFX.');
  const out = [];
  let skipped = 0;
  for (const block of blocks) {
    const end = block.search(/<\/STMTTRN>|<\/BANKTRANLIST>|<\/CCSTMTRS>|<\/STMTRS>/i);
    const fields = {};
    for (const m of (end >= 0 ? block.slice(0, end) : block).matchAll(/<([A-Za-z0-9.]+)>([^<\r\n]*)/g)) {
      fields[m[1].toUpperCase()] ??= decodeEntities(m[2].trim());
    }
    const date = parseDate((fields.DTPOSTED ?? '').slice(0, 8).replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3'));
    const amount = parseAmountCents(fields.TRNAMT ?? '');
    if (date === null || amount === null || amount === 0) {
      skipped += 1;
      continue;
    }
    const description = clean(fields.MEMO || fields.NAME || fields.TRNTYPE || '').slice(0, 200) || 'Sem descrição';
    out.push({ date, description, amount, externalId: clean(fields.FITID).slice(0, 100) || undefined });
  }
  if (out.length === 0) throw new StatementError('Não achei nenhum lançamento válido neste arquivo OFX.');
  if (out.length > MAX_ROWS)
    throw new StatementError(`O arquivo tem mais de ${MAX_ROWS} lançamentos. Envie um período menor.`);
  return { rows: out, skipped };
}

/** Escolhe o leitor pelo CONTEÚDO (um OFX enviado como .txt ou .csv ainda funciona); `kind` só desempata. */
export function parseStatement(kind, text) {
  return /<STMTTRN>/i.test(text) || kind === 'ofx' ? parseOfx(text) : parseStatementCsv(text);
}
