import type { Cents } from '@/types/entities';

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const oneDecimal = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: 1 });

/** "R$ 1.234,56" (centavos → texto pt-BR). O espaço após "R$" é o NBSP do Intl. */
export function formatBRL(cents: Cents): string {
  return brl.format(cents / 100);
}

/** Versão curta para gráficos: "R$ 950,00", "R$ 1,2 mil", "R$ 3,4 mi". */
export function formatBRLCompact(cents: Cents): string {
  const reais = Math.abs(cents) / 100;
  const sign = cents < 0 ? '-' : '';
  if (reais >= 1_000_000) return `${sign}R$ ${oneDecimal.format(reais / 1_000_000)} mi`;
  if (reais >= 1_000) return `${sign}R$ ${oneDecimal.format(reais / 1_000)} mil`;
  return formatBRL(cents);
}

/**
 * Converte texto em reais para centavos: "1.234,56" → 123456.
 * Aceita "R$" só no começo (antes ou depois do sinal), espaços e um sinal.
 * Sem vírgula, "1.234" é milhar (pt-BR) e "12.5" é decimal.
 * Devolve `null` se o texto não for um valor válido (ou tiver mais de 2 casas decimais).
 */
export function parseBRL(text: string): Cents | null {
  const prefix = /^([+-]?)(?:R\$)?([+-]?)(.*)$/i.exec(text.replace(/\s/g, ''));
  if (!prefix) return null;
  const [, signBefore = '', signAfter = '', body = ''] = prefix;
  if (signBefore !== '' && signAfter !== '') return null;
  const negative = signBefore === '-' || signAfter === '-';
  const s = body;
  if (s === '') return null;

  let intPart: string;
  let fracPart = '';
  if (s.includes(',')) {
    const [rawInt = '', rawFrac = '', ...rest] = s.split(',');
    if (rest.length > 0) return null;
    if (rawInt !== '' && !/^\d{1,3}(\.\d{3})+$|^\d+$/.test(rawInt)) return null;
    intPart = rawInt.replaceAll('.', '');
    fracPart = rawFrac;
  } else if (/^\d{1,3}(\.\d{3})+$/.test(s)) {
    intPart = s.replaceAll('.', '');
  } else if (/^\d+\.\d{1,2}$/.test(s)) {
    [intPart = '', fracPart = ''] = s.split('.');
  } else if (/^\d+$/.test(s)) {
    intPart = s;
  } else {
    return null;
  }
  if (intPart === '' && fracPart === '') return null;
  if (!/^\d*$/.test(fracPart) || fracPart.length > 2) return null;

  const cents = Number(intPart || '0') * 100 + Number(fracPart.padEnd(2, '0'));
  if (!Number.isSafeInteger(cents)) return null;
  return negative ? -cents : cents;
}

/**
 * Divide `total` em `n` parcelas. Os centavos que sobram vão na 1ª parcela
 * (docs/CONTRATOS.md): 1000 em 3 → [334, 333, 333]. A soma sempre fecha o total.
 */
export function splitInstallments(total: Cents, n: number): Cents[] {
  if (!Number.isInteger(total) || total < 0)
    throw new RangeError('O total deve ser um inteiro em centavos, não negativo.');
  if (!Number.isInteger(n) || n < 1) throw new RangeError('O número de parcelas deve ser um inteiro maior que zero.');
  const base = Math.floor(total / n);
  const remainder = total - base * n;
  return Array.from({ length: n }, (_, i) => (i === 0 ? base + remainder : base));
}
