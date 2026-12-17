import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';

import type { IsoDate, YearMonth } from '@/types/entities';

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MONTH_RE = /^(\d{4})-(\d{2})$/;
const DAY_MS = 86_400_000;

function pad(n: number, size = 2): string {
  return String(n).padStart(size, '0');
}

/** `YYYY-MM-DD` válido de verdade (rejeita 2026-02-30). */
export function isIsoDate(value: string): boolean {
  const m = ISO_DATE_RE.exec(value);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d;
}

/** `YYYY-MM` válido. */
export function isYearMonth(value: string): boolean {
  const m = MONTH_RE.exec(value);
  if (!m) return false;
  const mo = Number(m[2]);
  return mo >= 1 && mo <= 12;
}

function monthParts(ym: YearMonth): { y: number; m: number } {
  const match = MONTH_RE.exec(ym);
  if (!match || !isYearMonth(ym)) throw new RangeError(`Mês inválido: "${ym}"`);
  return { y: Number(match[1]), m: Number(match[2]) };
}

function dateParts(iso: IsoDate): { y: number; m: number; d: number } {
  const match = ISO_DATE_RE.exec(iso);
  if (!match || !isIsoDate(iso)) throw new RangeError(`Data inválida: "${iso}"`);
  return { y: Number(match[1]), m: Number(match[2]), d: Number(match[3]) };
}

/** Fuso padrão do app (Configurações → `timezone`). */
export const DEFAULT_TIME_ZONE = 'America/Sao_Paulo';

/**
 * Configuração de calendário do app: fuso de "hoje" e dia de início do mês financeiro. É preenchida a partir das
 * Configurações (`setAppCalendar`) para que o `todayISO()` sem argumentos, usado por todas as telas, siga o fuso
 * escolhido. As funções de cálculo (resumo, projeção...) NÃO leem isto: recebem `today` e `monthStartDay` por parâmetro.
 */
const appCalendar = { timeZone: DEFAULT_TIME_ZONE, monthStartDay: 1 };

export function setAppCalendar(config: { timeZone?: string; monthStartDay?: number }): void {
  if (config.timeZone !== undefined) appCalendar.timeZone = config.timeZone;
  if (config.monthStartDay !== undefined) appCalendar.monthStartDay = config.monthStartDay;
}

export const getAppCalendar = (): Readonly<typeof appCalendar> => appCalendar;

const dayFormatters = new Map<string, Intl.DateTimeFormat>();

/** Data de hoje em `YYYY-MM-DD` no fuso `timeZone` (padrão: o das Configurações). Aceita `now` para testes. */
export function todayISO(now: Date = new Date(), timeZone: string = appCalendar.timeZone): IsoDate {
  let formatter = dayFormatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
    dayFormatters.set(timeZone, formatter);
  }
  const parts = formatter.formatToParts(now);
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return `${part('year').padStart(4, '0')}-${part('month')}-${part('day')}`;
}

/** Mês de uma data ISO: "2026-12-10" → "2026-12". */
export function monthOf(iso: IsoDate): YearMonth {
  const { y, m } = dateParts(iso);
  return `${pad(y, 4)}-${pad(m)}`;
}

/** Soma `n` meses (pode ser negativo) a um `YYYY-MM`. */
export function addMonthsToMonth(ym: YearMonth, n: number): YearMonth {
  const { y, m } = monthParts(ym);
  const index = y * 12 + (m - 1) + n;
  return `${pad(Math.floor(index / 12), 4)}-${pad((index % 12) + 1)}`;
}

/** Meses de calendário entre dois `YYYY-MM`: `later − earlier` (negativo se `later` vem antes). */
export function differenceInCalendarMonths(later: YearMonth, earlier: YearMonth): number {
  const a = monthParts(later);
  const b = monthParts(earlier);
  return (a.y - b.y) * 12 + (a.m - b.m);
}

/** Lista de meses de `from` a `to`, inclusive. */
export function monthRange(from: YearMonth, to: YearMonth): YearMonth[] {
  const count = differenceInCalendarMonths(to, from);
  return Array.from({ length: Math.max(0, count + 1) }, (_, i) => addMonthsToMonth(from, i));
}

/** Quantidade de dias do mês. */
export function daysInMonth(ym: YearMonth): number {
  const { y, m } = monthParts(ym);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** Data no mês `ym` com o dia pedido, limitado ao último dia (dia 31 em fevereiro → 28/29). */
export function dateInMonth(ym: YearMonth, day: number): IsoDate {
  const { y, m } = monthParts(ym);
  const clamped = Math.min(Math.max(1, Math.trunc(day)), daysInMonth(ym));
  return `${pad(y, 4)}-${pad(m)}-${pad(clamped)}`;
}

/** Soma dias a uma data ISO (aritmética em UTC: sem surpresa de horário de verão). */
export function addDaysISO(iso: IsoDate, days: number): IsoDate {
  const { y, m, d } = dateParts(iso);
  const date = new Date(Date.UTC(y, m - 1, d) + days * DAY_MS);
  return `${pad(date.getUTCFullYear(), 4)}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

/** Dias entre duas datas ISO: `later − earlier`. */
export function differenceInDays(later: IsoDate, earlier: IsoDate): number {
  const a = dateParts(later);
  const b = dateParts(earlier);
  return Math.round((Date.UTC(a.y, a.m - 1, a.d) - Date.UTC(b.y, b.m - 1, b.d)) / DAY_MS);
}

/** Converte `YYYY-MM-DD` em `Date` local (meia-noite). */
export function parseIsoDate(iso: IsoDate): Date {
  const { y, m, d } = dateParts(iso);
  return new Date(y, m - 1, d);
}

/** `Date` → `YYYY-MM-DD` (local). */
export function toIsoDate(date: Date): IsoDate {
  return `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

// ------------------------------------------------------------ mês financeiro

/**
 * Mês financeiro (`monthStartDay` = D, 1–28): o mês `YYYY-MM` vai do dia D desse mês até o dia D−1 do mês seguinte
 * (D = 1 é o mês de calendário). Ex.: D = 5 → "2026-12" é 05/12/2026 a 04/01/2027. Se D for maior que o último dia
 * de um mês (só ocorreria com D ≥ 29, que o schema não aceita), o início é o último dia desse mês.
 */
export function financialMonthStart(ym: YearMonth, startDay: number): IsoDate {
  return dateInMonth(ym, startDay);
}

/** Último dia do mês financeiro `ym` (o dia anterior ao início do seguinte). */
export function financialMonthEnd(ym: YearMonth, startDay: number): IsoDate {
  return addDaysISO(dateInMonth(addMonthsToMonth(ym, 1), startDay), -1);
}

/** Mês financeiro em que cai uma data: "2026-12-04" com D = 5 → "2026-11". */
export function financialMonthOf(iso: IsoDate, startDay: number): YearMonth {
  const month = monthOf(iso);
  const start = Math.min(Math.max(1, Math.trunc(startDay)), daysInMonth(month));
  return Number(iso.slice(8, 10)) >= start ? month : addMonthsToMonth(month, -1);
}

/** Quantidade de dias do mês financeiro. */
export function daysInFinancialMonth(ym: YearMonth, startDay: number): number {
  return differenceInDays(financialMonthEnd(ym, startDay), financialMonthStart(ym, startDay)) + 1;
}

/** Data com o dia do mês `day` (ex.: dia 10) que cai dentro do mês financeiro `ym`. */
export function dateInFinancialMonth(ym: YearMonth, day: number, startDay: number): IsoDate {
  return day >= startDay ? dateInMonth(ym, day) : dateInMonth(addMonthsToMonth(ym, 1), day);
}

/** Formata uma data ISO em pt-BR. Padrão "10/12/2026"; aceita padrões do date-fns ("d 'de' MMM"). */
export function formatDate(iso: IsoDate, pattern = 'dd/MM/yyyy'): string {
  return format(parseIsoDate(iso), pattern, { locale: ptBR });
}

/** Primeiro dia do mês como Date local; setFullYear evita que anos < 100 virem 19xx. */
function firstDayOf(ym: YearMonth): Date {
  const { y, m } = monthParts(ym);
  const date = new Date(2000, m - 1, 1);
  date.setFullYear(y);
  return date;
}

/** "dezembro de 2026". */
export function monthLabel(ym: YearMonth): string {
  return format(firstDayOf(ym), "MMMM 'de' yyyy", { locale: ptBR });
}

/** "dez/26" (eixos de gráfico). */
export function monthLabelShort(ym: YearMonth): string {
  return format(firstDayOf(ym), 'MMM/yy', { locale: ptBR });
}
