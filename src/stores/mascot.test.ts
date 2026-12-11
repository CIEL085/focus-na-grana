import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { TIPS } from '@/components/mascot/tips';

import { DEFAULT_REACTION_MS, resolveMascotState, useMascotStore } from './mascot';

const initial = useMascotStore.getState();
const current = () => resolveMascotState(useMascotStore.getState());

beforeEach(() => {
  vi.useFakeTimers();
  useMascotStore.setState({ ...initial, derivedState: 'idle', reaction: null, devOverride: null }, true);
});
afterEach(() => {
  vi.useRealTimers();
});

describe('store do mascote', () => {
  it('começa em idle', () => {
    expect(current()).toBe('idle');
  });

  it('o estado derivado dos dados (Etapa 4) vira o estado base', () => {
    useMascotStore.getState().setDerivedState('worried');
    expect(current()).toBe('worried');
  });

  it('reação pontual expira e volta ao estado base', () => {
    useMascotStore.getState().setDerivedState('happy');
    useMascotStore.getState().reactTo('proud', 'Investimento cadastrado!');
    expect(current()).toBe('proud');
    expect(useMascotStore.getState().tip.text).toBe('Investimento cadastrado!');
    expect(useMascotStore.getState().bubbleOpen).toBe(true);

    vi.advanceTimersByTime(DEFAULT_REACTION_MS - 1);
    expect(current()).toBe('proud');
    vi.advanceTimersByTime(1);
    expect(current()).toBe('happy');
    expect(useMascotStore.getState().bubbleOpen).toBe(false);
  });

  it('uma nova reação reinicia o tempo da anterior', () => {
    const { reactTo } = useMascotStore.getState();
    reactTo('proud', undefined, 1000);
    vi.advanceTimersByTime(800);
    reactTo('celebrate', undefined, 1000);
    vi.advanceTimersByTime(800);
    expect(current()).toBe('celebrate');
    vi.advanceTimersByTime(200);
    expect(current()).toBe('idle');
  });

  it('sem mensagem, a reação usa uma frase do estado', () => {
    useMascotStore.getState().reactTo('sad');
    expect(TIPS.sad).toContain(useMascotStore.getState().tip.text);
  });

  it('override de dev vence a reação e o estado derivado, e pode ser desfeito', () => {
    const s = useMascotStore.getState();
    s.setDerivedState('happy');
    s.reactTo('proud');
    s.setDevOverride('alert');
    expect(current()).toBe('alert');
    expect(TIPS.alert).toContain(useMascotStore.getState().tip.text);
    vi.advanceTimersByTime(DEFAULT_REACTION_MS);
    expect(current()).toBe('alert');
    useMascotStore.getState().setDevOverride(null);
    expect(current()).toBe('happy');
  });

  it('nextTip não repete a frase anterior e a rotação respeita reação com mensagem', () => {
    for (let i = 0; i < 30; i++) {
      const before = useMascotStore.getState().tip.text;
      useMascotStore.getState().nextTip();
      expect(useMascotStore.getState().tip.text).not.toBe(before);
    }
    useMascotStore.getState().reactTo('proud', 'Mensagem fixa');
    useMascotStore.getState().nextTip();
    expect(useMascotStore.getState().tip.text).toBe('Mensagem fixa');
    useMascotStore.getState().nextTip({ force: true });
    expect(useMascotStore.getState().tip.text).not.toBe('Mensagem fixa');
  });

  it('frases da situação: a mais importante primeiro, misturadas com o banco, e somem na reação', () => {
    const s = useMascotStore.getState();
    s.setDerivedState('worried');
    s.setContextTips(['Faltam R$ 380 para fechar o mês', 'Você já usou 82% do limite do Inter']);
    s.nextTip({ force: true });
    expect(useMascotStore.getState().tip.text).toBe('Faltam R$ 380 para fechar o mês');
    useMascotStore.getState().nextTip();
    expect(useMascotStore.getState().tip.text).toBe('Você já usou 82% do limite do Inter');
    useMascotStore.getState().nextTip();
    expect(TIPS.worried).toContain(useMascotStore.getState().tip.text);

    // Mesmo conteúdo não reinicia a rotação; conteúdo novo volta para a mais importante
    useMascotStore
      .getState()
      .setContextTips(['Faltam R$ 380 para fechar o mês', 'Você já usou 82% do limite do Inter']);
    useMascotStore.getState().nextTip();
    expect(useMascotStore.getState().tip.text).toBe('Faltam R$ 380 para fechar o mês');
    useMascotStore.getState().setContextTips(['Sobram R$ 120 até o fim do mês']);
    useMascotStore.getState().nextTip();
    expect(useMascotStore.getState().tip.text).toBe('Sobram R$ 120 até o fim do mês');

    useMascotStore.getState().setDevOverride('sad');
    expect(TIPS.sad).toContain(useMascotStore.getState().tip.text);
    useMascotStore.getState().nextTip({ force: true });
    expect(TIPS.sad).toContain(useMascotStore.getState().tip.text);
  });

  it('dismissBubble fecha o balão', () => {
    useMascotStore.getState().nextTip();
    expect(useMascotStore.getState().bubbleOpen).toBe(true);
    useMascotStore.getState().dismissBubble();
    expect(useMascotStore.getState().bubbleOpen).toBe(false);
  });

  it('acena só na primeira visita da sessão', () => {
    const data = new Map<string, string>();
    vi.stubGlobal('sessionStorage', {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
    });
    useMascotStore.getState().greetOnce();
    expect(current()).toBe('wave');
    vi.advanceTimersByTime(6000);
    expect(current()).toBe('idle');
    useMascotStore.getState().greetOnce();
    expect(current()).toBe('idle');
    vi.unstubAllGlobals();
  });
});
