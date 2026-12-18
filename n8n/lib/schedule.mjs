// Datas e horários por fuso (alertas de vencimento e dicas semanais). Funções puras.
//
// ATENÇÃO: os nós Code dos workflows carregam uma CÓPIA deste arquivo (sem os `export`), montada por
// `node scripts/n8n-gerar.mjs`. Mudou aqui? Rode o gerador e commite os JSON (o teste acusa se esquecer).

const DEFAULT_TIMEZONE = 'America/Sao_Paulo';

/** Data (AAAA-MM-DD) e hora (0-23) locais de `now` no fuso `timeZone`. Fuso inválido cai no de São Paulo. */
export function localParts(now, timeZone) {
  const format = (tz) =>
    new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(now);
  let parts;
  try {
    parts = format(timeZone || DEFAULT_TIMEZONE);
  } catch {
    parts = format(DEFAULT_TIMEZONE);
  }
  const get = (type) => parts.find((p) => p.type === type)?.value ?? '';
  return { date: `${get('year')}-${get('month')}-${get('day')}`, hour: Number(get('hour')) };
}

/**
 * Está na hora de mandar o alerta desta pessoa? Vale da hora configurada até `graceHours` depois (no mesmo dia),
 * assim uma rodada perdida (N8N fora do ar, envio que falhou) é recuperada na hora seguinte. O envio em si é
 * deduplicado por dia no banco, então nunca sai duas vezes.
 */
export function isAlertWindow(now, timeZone, alertHour, graceHours = 3) {
  const { hour } = localParts(now, timeZone);
  return hour >= alertHour && hour <= Math.min(23, alertHour + graceHours);
}

/** Soma `days` a uma data ISO (aritmética em UTC, sem surpresa de horário de verão). */
export function addDays(isoDate, days) {
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** Semana ISO 8601 de uma data: '2026-W51'. */
export function isoWeekKey(isoDate) {
  const [y, m, d] = isoDate.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  const dayNumber = date.getUTCDay() || 7; // segunda = 1 ... domingo = 7
  date.setUTCDate(date.getUTCDate() + 4 - dayNumber); // quinta-feira da mesma semana
  const yearStart = Date.UTC(date.getUTCFullYear(), 0, 1);
  const week = Math.ceil(((date.getTime() - yearStart) / 86400000 + 1) / 7);
  return `${date.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}
