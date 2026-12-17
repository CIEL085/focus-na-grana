export interface StatementRow {
  date: string;
  description: string;
  /** Centavos, com sinal (negativo = saída). */
  amount: number;
  externalId?: string | undefined;
}
export interface ParsedStatement {
  rows: StatementRow[];
  skipped: number;
}
export class StatementError extends Error {}
export function decodeText(buffer: { toString(encoding: string): string }): string;
export function parseDate(raw: unknown): string | null;
export function parseAmountCents(raw: unknown): number | null;
export function detectDelimiter(text: string): string;
export function splitCsv(text: string, delimiter: string): string[][];
export function parseStatementCsv(text: string): ParsedStatement;
export function parseOfx(text: string): ParsedStatement;
export function parseStatement(kind: string, text: string): ParsedStatement;
