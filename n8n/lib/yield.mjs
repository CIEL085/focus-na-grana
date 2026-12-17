// Rentabilidade diária pelo CDI/Selic do Banco Central. Funções puras.
//
// ATENÇÃO: o nó "Calcular rendimento" do workflow carrega uma CÓPIA deste arquivo (sem os `export`), montada por
// `node scripts/n8n-gerar.mjs`. Mudou aqui? Rode o gerador e commite os JSON (o teste acusa se esquecer).

/**
 * Resposta da API SGS do Banco Central (`.../dados/ultimos/1?formato=json`):
 * [{ "data": "15/12/2026", "valor": "0.055131" }]. `valor` é a taxa DIÁRIA em % (séries 12 = CDI, 11 = Selic).
 * Devolve { date: 'AAAA-MM-DD', dailyPct: 0.055131 } ou lança Error.
 */
export function parseBcbRate(payload) {
  const last = Array.isArray(payload) ? payload.at(-1) : undefined;
  const dateMatch = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(last?.data ?? ''));
  const dailyPct = Number(String(last?.valor ?? '').replace(',', '.'));
  if (!dateMatch || !Number.isFinite(dailyPct) || dailyPct <= 0 || dailyPct >= 5) {
    throw new Error('Resposta inesperada do Banco Central (data ou taxa inválida).');
  }
  return { date: `${dateMatch[3]}-${dateMatch[2]}-${dateMatch[1]}`, dailyPct };
}

/**
 * Valor novo (centavos) depois de UM dia útil: atual × (1 + taxa diária do indexador × % do indexador).
 * Ex.: R$ 1.000,00 a 100% do CDI com CDI diário de 0,055131% -> R$ 1.000,55.
 */
export function dailyYield(currentCents, indexDailyPct, ratePct) {
  return Math.round(currentCents * (1 + (indexDailyPct / 100) * (ratePct / 100)));
}

/**
 * Quais investimentos rendem agora. `investments` vem de `n8n_yield_investments()`; `rates` = { cdi, selic }
 * (cada um { date, dailyPct }). Pula quem já recebeu a taxa dessa data (`yield_updated_at >= date`):
 * rodar duas vezes no dia, ou no fim de semana (a última taxa continua a de sexta), não rende duas vezes.
 * Devolve o formato de `n8n_apply_yields`: [{ id, current_amount, date }].
 */
export function planYieldUpdates(investments, rates) {
  const updates = [];
  for (const inv of investments) {
    const rate = rates[inv.yield_index];
    if (!rate || (inv.yield_updated_at && inv.yield_updated_at >= rate.date)) continue;
    updates.push({
      id: inv.id,
      current_amount: dailyYield(Number(inv.current_amount), rate.dailyPct, Number(inv.yield_rate)),
      date: rate.date,
    });
  }
  return updates;
}
