// Textos dos alertas e pedido/validação das dicas por IA. Funções puras.
//
// ATENÇÃO: os nós Code dos workflows carregam uma CÓPIA deste arquivo (sem os `export`), montada por
// `node scripts/n8n-gerar.mjs`. Mudou aqui? Rode o gerador e commite os JSON (o teste acusa se esquecer).

const MASCOT_STATES = ['idle', 'happy', 'proud', 'thinking', 'pointing', 'worried', 'alert', 'counting', 'investing'];

export const TIPS_MODEL = 'claude-haiku-5-5';

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
export const formatBrl = (cents) => brl.format(cents / 100);
const formatDay = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

function whenLabel(daysLeft) {
  if (daysLeft < -1) return `atrasou há ${-daysLeft} dias`;
  if (daysLeft === -1) return 'atrasou ontem';
  if (daysLeft === 0) return 'vence hoje';
  if (daysLeft === 1) return 'vence amanhã';
  return `vence em ${daysLeft} dias`;
}

/**
 * Resumo diário de vencimentos. `digest` = resposta de `n8n_due_digest`
 * ({ count, total, items: [{ label, due_date, amount, days_left }] }). Texto puro (serve para e-mail e Telegram).
 */
export function buildDueMessage(digest) {
  const lines = digest.items.map(
    (i) => `- ${i.label}: ${whenLabel(i.days_left)} (${formatDay(i.due_date)}), ${formatBrl(i.amount)}`,
  );
  const late = digest.items.filter((i) => i.days_left < 0).length;
  const title = digest.count === 1 ? 'Fox: 1 conta pedindo atenção' : `Fox: ${digest.count} contas pedindo atenção`;
  const intro = late > 0 ? 'Tem conta atrasada por aqui. Vamos resolver?' : 'Dá uma olhada no que vem por aí:';
  return {
    title,
    body: `${intro}\n\n${lines.join('\n')}\n\nTotal: ${formatBrl(digest.total)}\n\nFocus na Grana`,
  };
}

const TIPS_SYSTEM = `Você é o Fox, o mascote do app de finanças pessoais Focus na Grana. Fale em português do Brasil, com tom simpático, direto e sem sermão.
Receberá os totais dos últimos 30 dias por categoria (valores em reais). Escreva de 3 a 5 dicas curtas e práticas sobre os hábitos de gasto, citando as categorias e os números.
Regras: não dê conselho de investimento (não recomende comprar, vender ou aplicar em nenhum ativo, fundo, cripto ou ação); não invente dados que não estão nos totais; não peça informações pessoais; não use links.
Responda SOMENTE com JSON, sem texto fora dele, neste formato:
{"tips":[{"title":"até 60 caracteres","body":"até 280 caracteres","mood":"um de: ${MASCOT_STATES.join(', ')}"}]}`;

/**
 * Corpo da chamada à API da Anthropic. Manda SÓ totais por categoria (nunca descrição de lançamento).
 * `totals` = resposta de `n8n_category_totals`.
 */
export function buildTipsRequest(totals, model = TIPS_MODEL) {
  const reais = (cents) => Math.round(cents) / 100;
  const expense = totals.expense_total || 0;
  const data = {
    periodo: { de: totals.from, ate: totals.to },
    receitas_total_reais: reais(totals.income_total || 0),
    despesas_total_reais: reais(expense),
    categorias: totals.categories.slice(0, 12).map((c) => ({
      nome: c.name,
      tipo: c.kind === 'expense' ? 'despesa' : c.kind === 'income' ? 'receita' : 'investimento',
      total_reais: reais(c.total),
      ...(c.kind === 'expense' && expense > 0
        ? { percentual_das_despesas: Math.round((c.total / expense) * 100) }
        : {}),
    })),
  };
  return {
    model,
    max_tokens: 700,
    system: TIPS_SYSTEM,
    messages: [{ role: 'user', content: JSON.stringify(data) }],
  };
}

// Verbo de compra/venda perto de um ativo: dica com cara de recomendação de investimento é descartada.
const ADVICE =
  /\b(compr\w+|vend\w+|aplic\w+|invist\w+|resgat\w+)\b[^.]{0,60}\b(a[cç][aã]o|a[cç][oõ]es|cripto\w*|bitcoin|fiis?|fundos?|cdb|tesouro|bolsa)\b/i;

/**
 * Valida a resposta do modelo (`content[0].text` da API). Devolve { ok: true, tips: [{ title, body, mood }] }
 * com 3 a 5 dicas válidas, ou { ok: false, error }. Dica com link, tag ou cara de conselho de investimento é descartada.
 */
export function validateTips(text) {
  const start = String(text ?? '').indexOf('{');
  const end = String(text ?? '').lastIndexOf('}');
  let parsed;
  try {
    parsed = JSON.parse(String(text).slice(start, end + 1));
  } catch {
    return { ok: false, error: 'A IA não devolveu um JSON válido.' };
  }
  if (!parsed || !Array.isArray(parsed.tips)) return { ok: false, error: 'O JSON não tem a lista "tips".' };
  const tips = [];
  for (const raw of parsed.tips) {
    const title = typeof raw?.title === 'string' ? raw.title.trim() : '';
    const body = typeof raw?.body === 'string' ? raw.body.trim() : '';
    if (!title || !body || title.length > 80 || body.length > 400) continue;
    if (/https?:|www\.|[<>]/i.test(`${title} ${body}`) || ADVICE.test(`${title} ${body}`)) continue;
    tips.push({ title, body, mood: MASCOT_STATES.includes(raw.mood) ? raw.mood : null });
  }
  if (tips.length < 3) return { ok: false, error: 'Menos de 3 dicas válidas.' };
  return { ok: true, tips: tips.slice(0, 5) };
}
