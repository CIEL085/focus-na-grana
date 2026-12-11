import type { TipsFrequency } from '@/stores/ui-preferences';
import type { MascotState } from '@/types';

/**
 * Banco de frases do Fox por estado (PLANEJAMENTO §5.2). Tom: amigo esperto, bem-humorado, nunca julgador.
 * Dicas de investimento são educativas e genéricas: nada de recomendar ativo, produto ou corretora.
 * Todo estado precisa de 2+ frases para a rotação nunca repetir a mesma em seguida.
 */
export const TIPS: Record<MascotState, readonly string[]> = {
  idle: [
    'Tudo tranquilo por aqui. Quer lançar uma despesa rapidinho? É só apertar N.',
    'Dica: dar nome claro aos lançamentos ajuda muito na hora de revisar o mês.',
    'Cada centavo anotado vira informação. Pouco a pouco o quadro fica completo!',
    'Reservar um valorzinho logo que o dinheiro entra costuma ser mais fácil do que guardar o que sobra.',
  ],
  wave: [
    'Oi! Eu sou o Fox. Vou ficar por aqui de olho nas suas finanças, sem julgamento.',
    'Que bom te ver! Bora dar uma olhada em como o mês está indo?',
    'Olá! Qualquer coisa, é só clicar em mim que eu dou uma dica.',
  ],
  happy: [
    'Saldo no azul! Bom momento para respirar fundo e curtir um pouquinho.',
    'Estamos bem por aqui! Que tal separar uma parte do que sobrou para uma meta?',
    'Contas em dia dão aquela leveza, né? Boa!',
  ],
  celebrate: [
    'Conseguiu! Isso merece confete. Parabéns pela conquista!',
    'Meta batida! Cada passo pequeno contou. Hoje a comemoração é sua.',
    'Mês fechado no azul! Dá para sorrir de orelha a orelha.',
  ],
  proud: [
    'Que orgulho! Investir é construir, um passo de cada vez.',
    'Reserva ou investimento novo: seu eu do futuro já agradece.',
    'Olha só o que você fez! Constância é o que mais faz diferença.',
  ],
  thinking: [
    'Uma ideia: revisar assinaturas de vez em quando mostra o que ainda faz sentido para você.',
    'Dica: quando o orçamento aperta, olhe primeiro as categorias maiores. É onde um ajuste pesa mais.',
    'Dar um destino para cada real antes do mês começar ajuda a evitar surpresas.',
    'Reserva de emergência costuma ser o primeiro passo antes de pensar em investir mais longe.',
  ],
  pointing: [
    'Olha ali! Esse é um cantinho que vale a pena conhecer.',
    'Psiu, repara nesse detalhe: ele ajuda bastante no dia a dia.',
    'Por aqui você encontra o que precisa. Eu te mostro!',
  ],
  worried: [
    'Opa, esse gasto está maior do que o costume. Sem drama: dá para ajustar com calma.',
    'O cartão está chegando perto do limite. Vale conferir a fatura com carinho.',
    'Um ajustezinho agora evita um aperto depois. Eu ajudo a achar onde.',
  ],
  alert: [
    'Atenção, tem uma conta pedindo carinho. Quanto antes resolver, mais leve fica.',
    'Hmm, o saldo previsto ficou apertado. Vamos olhar juntos o que dá para reorganizar?',
    'Orelha em pé: confira os vencimentos dos próximos dias. Dá tempo de se organizar!',
  ],
  sad: [
    'Esse mês fechou no vermelho, mas acontece com todo mundo. O próximo é uma página nova.',
    'Sem culpa. O importante é entender o que aconteceu e seguir em frente.',
    'Um mês difícil não define o ano. Bora montar um plano leve para o próximo?',
  ],
  sleeping: [
    'Zzz... Por aqui ainda está vazio. Que tal fazer o primeiro lançamento?',
    'Nada por enquanto. Quando você registrar algo, eu acordo!',
    'Tudo quietinho... Um lançamento já me deixa animado.',
  ],
  counting: [
    'Contando as moedas... um instante!',
    'Fazendo as contas e projeções. Já volto com o resultado!',
    'Somando tudo direitinho. Matemática é comigo mesmo.',
  ],
  investing: [
    'Investir é plantar: o tempo trabalha a seu favor. Paciência é a melhor regadora.',
    'Diversificar significa não colocar todos os ovos na mesma cesta. Vale como princípio geral.',
    'Antes de investir, vale entender o risco, o prazo e a liquidez. Cada objetivo pede um perfil.',
    'Juros compostos: o rendimento também rende. Quanto mais cedo começar, maior o efeito.',
  ],
  searching: [
    'Procurei por todo lado e não achei nada. Tenta mudar os filtros?',
    'Nada por aqui com esses filtros. Que tal uma busca mais ampla?',
    'Hmm, a lupa não encontrou. Talvez o período esteja diferente do esperado.',
  ],
  avatar: ['Oi, sou eu, o Fox! Clique para ver uma dica.', 'Toque em mim sempre que quiser uma dica rápida.'],
};

/** Intervalo da rotação automática por preferência (minutos). */
const TIP_MINUTES: Record<TipsFrequency, number> = { low: 20, normal: 10, high: 4 };

export function tipIntervalMs(frequency: TipsFrequency): number {
  return TIP_MINUTES[frequency] * 60_000;
}

/**
 * Sorteia uma frase do estado sem repetir a anterior (quando houver alternativa).
 * `random` é injetável para teste.
 */
export function pickTip(state: MascotState, previous: string | null, random: () => number = Math.random): string {
  const all = TIPS[state];
  const pool = all.length > 1 ? all.filter((t) => t !== previous) : all;
  const index = Math.min(pool.length - 1, Math.floor(random() * pool.length));
  return pool[index] ?? '';
}

/**
 * Mistura as frases sobre a situação real (`context`, da mais importante para a menos) com o banco genérico:
 * em cada 3 vezes, 2 falam da situação (em ordem, voltando ao início) e 1 usa uma frase do estado.
 * `turn` conta as vezes desde que o contexto mudou, então a vez 0 é sempre a frase mais importante.
 */
export function pickMixedTip(
  state: MascotState,
  previous: string | null,
  context: readonly string[],
  turn: number,
  random: () => number = Math.random,
): string {
  if (context.length === 0 || turn % 3 === 2) return pickTip(state, previous, random);
  const index = turn - Math.floor(turn / 3);
  const text = context[index % context.length];
  if (text !== previous) return text ?? pickTip(state, previous, random);
  return context.length > 1 ? (context[(index + 1) % context.length] ?? '') : pickTip(state, previous, random);
}

/** Tempo que o balão fica aberto: leitura + tempo proporcional ao tamanho (inclui a digitação). */
export function bubbleDurationMs(text: string): number {
  return 5000 + text.length * 45;
}
