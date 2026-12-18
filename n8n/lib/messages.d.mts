export interface DueItem {
  label: string;
  due_date: string;
  amount: number;
  days_left: number;
}
export interface DueDigest {
  count: number;
  total: number;
  items: DueItem[];
}
export interface CategoryTotals {
  from: string;
  to: string;
  income_total: number;
  expense_total: number;
  categories: { name: string; kind: string; total: number }[];
}
export interface TipsRequest {
  model: string;
  max_tokens: number;
  system: string;
  messages: { role: string; content: string }[];
}
export interface Tip {
  title: string;
  body: string;
  mood: string | null;
}
export const TIPS_MODEL: string;
export function formatBrl(cents: number): string;
export function buildDueMessage(digest: DueDigest): { title: string; body: string };
export function buildTipsRequest(totals: CategoryTotals, model?: string): TipsRequest;
export function validateTips(text: unknown): { ok: true; tips: Tip[] } | { ok: false; error: string };
