export interface BcbRate {
  date: string;
  dailyPct: number;
}
export interface YieldInvestment {
  id: string;
  current_amount: number | string;
  yield_index: string;
  yield_rate: number | string;
  yield_updated_at: string | null;
}
export interface YieldUpdate {
  id: string;
  current_amount: number;
  date: string;
}
export function parseBcbRate(payload: unknown): BcbRate;
export function dailyYield(currentCents: number, indexDailyPct: number, ratePct: number): number;
export function planYieldUpdates(
  investments: readonly YieldInvestment[],
  rates: Record<string, BcbRate | undefined>,
): YieldUpdate[];
