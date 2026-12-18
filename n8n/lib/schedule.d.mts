export function localParts(now: Date, timeZone: string | null | undefined): { date: string; hour: number };
export function isAlertWindow(
  now: Date,
  timeZone: string | null | undefined,
  alertHour: number,
  graceHours?: number,
): boolean;
export function addDays(isoDate: string, days: number): string;
export function isoWeekKey(isoDate: string): string;
