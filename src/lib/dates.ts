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

/** Data local de hoje em `YYYY-MM-DD` (aceita `now` para testes). */
export function todayISO(now: Date = new Date()): IsoDate {
  return `${pad(now.getFullYear(), 4)}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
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
  return todayISO(date);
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
