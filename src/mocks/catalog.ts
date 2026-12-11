/**
 * Catálogos fixos dos mocks: categorias padrão (PLANEJAMENTO §4.9), tags e dicas educativas (§4.8).
 * Tudo fictício e genérico. As dicas NUNCA recomendam um ativo específico.
 */
import type { Category, Tag, Tip } from '@/types/entities';

import { seedUuid } from './prng';

export const CAT = {
  moradia: seedUuid('cat-moradia'),
  alimentacao: seedUuid('cat-alimentacao'),
  transporte: seedUuid('cat-transporte'),
  lazer: seedUuid('cat-lazer'),
  saude: seedUuid('cat-saude'),
  educacao: seedUuid('cat-educacao'),
  assinaturas: seedUuid('cat-assinaturas'),
  compras: seedUuid('cat-compras'),
  financiamentos: seedUuid('cat-financiamentos'),
  outros: seedUuid('cat-outros'),
  salario: seedUuid('cat-salario'),
  freelas: seedUuid('cat-freelas'),
  extras: seedUuid('cat-extras'),
  investimentos: seedUuid('cat-investimentos'),
} as const;

const category = (
  id: string,
  name: string,
  kind: Category['kind'],
  color: string,
  icon: string,
  description: string,
  order: number,
): Category => ({ id, name, kind, color, icon, description, order, archived: false });

export const DEFAULT_CATEGORIES: Category[] = [
  category(CAT.moradia, 'Moradia', 'expense', '#6366F1', 'Home', 'Aluguel, condomínio, energia e internet.', 0),
  category(
    CAT.alimentacao,
    'Alimentação',
    'expense',
    '#F59E0B',
    'UtensilsCrossed',
    'Mercado, delivery e restaurantes.',
    1,
  ),
  category(CAT.transporte, 'Transporte', 'expense', '#3B82F6', 'Car', 'Combustível, aplicativos e manutenção.', 2),
  category(CAT.lazer, 'Lazer', 'expense', '#EC4899', 'Popcorn', 'Cinema, passeios e viagens.', 3),
  category(CAT.saude, 'Saúde', 'expense', '#10B981', 'HeartPulse', 'Plano de saúde, farmácia e consultas.', 4),
  category(CAT.educacao, 'Educação', 'expense', '#8B5CF6', 'GraduationCap', 'Cursos, livros e mensalidades.', 5),
  category(CAT.assinaturas, 'Assinaturas', 'expense', '#06B6D4', 'Tv', 'Streaming, apps e serviços recorrentes.', 6),
  category(CAT.compras, 'Compras', 'expense', '#F97316', 'ShoppingBag', 'Roupas, eletrônicos e presentes.', 7),
  category(
    CAT.financiamentos,
    'Financiamentos',
    'expense',
    '#EF4444',
    'Landmark',
    'Parcelas de financiamentos e empréstimos.',
    8,
  ),
  category(CAT.outros, 'Outros', 'expense', '#94A3B8', 'Package', 'Gastos que não cabem nas outras categorias.', 9),
  category(CAT.salario, 'Salário', 'income', '#22C55E', 'Briefcase', 'Salário e 13º.', 10),
  category(CAT.freelas, 'Freelas', 'income', '#14B8A6', 'Laptop', 'Trabalhos extras e prestação de serviço.', 11),
  category(CAT.extras, 'Extras', 'income', '#84CC16', 'Gift', 'Reembolsos, vendas e presentes recebidos.', 12),
  category(CAT.investimentos, 'Investimentos', 'investment', '#38BDF8', 'TrendingUp', 'Aportes e rendimentos.', 13),
];

export const TAG = {
  ifood: seedUuid('tag-ifood'),
  mercado: seedUuid('tag-mercado'),
  restaurante: seedUuid('tag-restaurante'),
  padaria: seedUuid('tag-padaria'),
  uber: seedUuid('tag-uber'),
  combustivel: seedUuid('tag-combustivel'),
  streaming: seedUuid('tag-streaming'),
  farmacia: seedUuid('tag-farmacia'),
  cinema: seedUuid('tag-cinema'),
  viagem: seedUuid('tag-viagem'),
  parcelado: seedUuid('tag-parcelado'),
  essencial: seedUuid('tag-essencial'),
} as const;

const tag = (id: string, name: string, color: string, categoryId?: string): Tag =>
  categoryId === undefined ? { id, name, color } : { id, name, color, categoryId };

export const DEFAULT_TAGS: Tag[] = [
  tag(TAG.ifood, 'ifood', '#EF4444', CAT.alimentacao),
  tag(TAG.mercado, 'mercado', '#F59E0B', CAT.alimentacao),
  tag(TAG.restaurante, 'restaurante', '#FB923C', CAT.alimentacao),
  tag(TAG.padaria, 'padaria', '#FBBF24', CAT.alimentacao),
  tag(TAG.uber, 'uber', '#3B82F6', CAT.transporte),
  tag(TAG.combustivel, 'combustível', '#0EA5E9', CAT.transporte),
  tag(TAG.streaming, 'streaming', '#06B6D4', CAT.assinaturas),
  tag(TAG.farmacia, 'farmácia', '#10B981', CAT.saude),
  tag(TAG.cinema, 'cinema', '#EC4899', CAT.lazer),
  tag(TAG.viagem, 'viagem', '#A855F7'),
  tag(TAG.parcelado, 'parcelado', '#64748B'),
  tag(TAG.essencial, 'essencial', '#22C55E'),
];

const tip = (n: number, title: string, body: string, tags: string[], triggerStatus?: Tip['triggerStatus']): Tip => {
  const id = seedUuid(`tip-${String(n).padStart(2, '0')}`);
  return triggerStatus === undefined ? { id, title, body, tags } : { id, title, body, tags, triggerStatus };
};

/** Conteúdo educativo e genérico: não é recomendação de compra de nenhum ativo. */
export const DEFAULT_TIPS: Tip[] = [
  tip(
    1,
    'O que é reserva de emergência',
    'É um dinheiro separado para imprevistos (saúde, desemprego, conserto urgente). Fica em algo de resgate rápido e baixo risco, longe do dinheiro do dia a dia. Uma referência comum é cobrir de 3 a 6 meses das suas despesas essenciais.',
    ['reserva', 'conceito'],
    'investing',
  ),
  tip(
    2,
    'Comece pela reserva',
    'Antes de buscar rendimentos maiores, monte a reserva de emergência. Ela evita que um imprevisto vire dívida no cartão ou no cheque especial.',
    ['reserva', 'primeiros passos'],
    'idle',
  ),
  tip(
    3,
    'Juros compostos: o tempo trabalha por você',
    'Nos juros compostos, o rendimento de hoje também rende amanhã. Por isso começar cedo, mesmo com valores pequenos e constantes, costuma pesar mais do que esperar para guardar muito de uma vez.',
    ['juros compostos', 'conceito'],
    'investing',
  ),
  tip(
    4,
    'Renda fixa e renda variável',
    'Na renda fixa, as regras de remuneração são conhecidas na contratação. Na variável, o retorno depende do mercado e pode ser negativo no curto prazo. Cada uma tem um papel; o que importa é o seu prazo e o quanto de oscilação você suporta.',
    ['renda fixa', 'renda variável', 'conceito'],
    'thinking',
  ),
  tip(
    5,
    'Diversificar reduz o risco de um único tropeço',
    'Não colocar todo o dinheiro no mesmo lugar diminui o estrago se algo der errado. Diversifique por tipo de investimento, prazo e instituição.',
    ['diversificação', 'risco'],
    'investing',
  ),
  tip(
    6,
    'Liquidez: quando você consegue resgatar',
    'Liquidez é a rapidez para transformar o investimento em dinheiro. Dinheiro que você pode precisar logo deve ficar onde o resgate é rápido; o que é para o longo prazo pode aceitar prazos maiores.',
    ['liquidez', 'conceito'],
    'thinking',
  ),
  tip(
    7,
    'Pague a fatura inteira',
    'Pagar só o mínimo do cartão joga o saldo para o crédito rotativo, que costuma ter dos juros mais altos do mercado. Sempre que possível, pague o valor total.',
    ['cartão', 'dívidas'],
    'worried',
  ),
  tip(
    8,
    'Use só uma parte do limite do cartão',
    'Manter o uso do limite abaixo de cerca de 30% dá folga para imprevistos e ajuda a enxergar o quanto do seu orçamento já está comprometido.',
    ['cartão', 'orçamento'],
    'worried',
  ),
  tip(
    9,
    'Cuidado com parcelas pequenas que somam muito',
    'Cada parcela parece leve, mas elas se acumulam nas faturas futuras. Antes de parcelar, olhe quanto do seu orçamento dos próximos meses já está comprometido.',
    ['parcelamento', 'cartão'],
    'worried',
  ),
  tip(
    10,
    'Conta atrasada: resolva primeiro as mais caras',
    'Se algo atrasou, priorize as dívidas com juros mais altos e tente negociar. Quanto antes você conversa com o credor, maiores as chances de um bom acordo.',
    ['dívidas', 'atrasos'],
    'alert',
  ),
  tip(
    11,
    'Mês no vermelho? Comece pelas despesas fixas',
    'Quando o mês fecha negativo, revise primeiro o que se repete todo mês (assinaturas, planos, serviços). Pequenos cortes recorrentes rendem mais do que um grande corte pontual.',
    ['orçamento', 'cortes'],
    'sad',
  ),
  tip(
    12,
    'Pague-se primeiro',
    'No dia em que o dinheiro entra, separe o valor da sua meta antes de pagar o resto. Guardar o que sobra raramente funciona, porque quase nunca sobra.',
    ['hábitos', 'metas'],
    'happy',
  ),
  tip(
    13,
    'Uma regra simples de orçamento',
    'Um ponto de partida popular é dividir a renda em necessidades, desejos e futuro (por exemplo 50/30/20). Ajuste os percentuais à sua realidade; a graça é ter um plano.',
    ['orçamento', 'conceito'],
    'thinking',
  ),
  tip(
    14,
    'Meta boa tem valor e prazo',
    '"Juntar dinheiro" é vago. "Juntar R$ 6.000 até junho" dá para acompanhar, calcular quanto guardar por mês e comemorar cada marco.',
    ['metas', 'hábitos'],
    'pointing',
  ),
  tip(
    15,
    'Meta batida: e agora?',
    'Parabéns! Reveja o aporte que sobrou no orçamento: dá para direcionar o mesmo valor para a próxima meta e manter o hábito sem sentir.',
    ['metas', 'hábitos'],
    'celebrate',
  ),
  tip(
    16,
    'Inflação come o poder de compra',
    'Dinheiro parado perde valor ao longo do tempo porque os preços sobem. Compare o que seu dinheiro rende com a inflação para saber se ele está realmente crescendo.',
    ['inflação', 'conceito'],
    'thinking',
  ),
  tip(
    17,
    'Entenda o custo de um financiamento',
    'Olhe o custo efetivo total, não só a parcela. Parcela baixa em prazo muito longo costuma significar muito mais juros pagos no final.',
    ['dívidas', 'financiamento'],
    'thinking',
  ),
  tip(
    18,
    'Revise suas assinaturas',
    'Uma vez por trimestre, liste o que você assina e o quanto usa de verdade. Cancelar o que não faz falta é um dos cortes mais indolores.',
    ['assinaturas', 'cortes'],
    'searching',
  ),
  tip(
    19,
    'Reserva completa: mantenha e acompanhe',
    'Quando a reserva chega ao tamanho planejado, o próximo passo é só mantê-la corrigida conforme suas despesas mudam, e direcionar novos aportes para outros objetivos.',
    ['reserva', 'metas'],
    'proud',
  ),
  tip(
    20,
    'Antes de investir, entenda o produto',
    'Se você não consegue explicar em uma frase como o investimento rende, quais são os riscos e quando dá para resgatar, ainda falta estudar. Este app é educativo e não faz recomendação de ativos.',
    ['investimentos', 'risco', 'educação'],
    'thinking',
  ),
  tip(
    21,
    'Dinheiro vivo também conta',
    'Gastos pequenos em dinheiro somem do radar. Anote ou ajuste o saldo da carteira de vez em quando para o app refletir a realidade.',
    ['hábitos', 'carteira'],
    'counting',
  ),
  tip(
    22,
    'Juros compostos também jogam contra',
    'A mesma conta que faz o dinheiro investido crescer faz uma dívida crescer quando ela fica rolando. Por isso quitar ou renegociar dívidas caras costuma vir antes de investir: é um "rendimento" garantido.',
    ['juros compostos', 'dívidas'],
    'thinking',
  ),
  tip(
    23,
    'Prazo, risco e retorno andam juntos',
    'Em geral, quem busca mais retorno aceita mais oscilação ou prazos maiores. Antes de escolher onde aplicar, defina para quando é o dinheiro: objetivo de curto prazo combina com previsibilidade; de longo prazo tolera mais variação.',
    ['renda fixa', 'renda variável', 'risco'],
    'thinking',
  ),
  tip(
    24,
    'Diversificar não é só ter muitos produtos',
    'Vários investimentos que reagem do mesmo jeito às mesmas notícias não diversificam de verdade. O que reduz o risco é combinar coisas com comportamentos diferentes, prazos diferentes e emissores diferentes.',
    ['diversificação', 'risco'],
    'investing',
  ),
];
