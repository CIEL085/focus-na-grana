import { describe, expect, it } from 'vitest';

import type { AppData } from '@/types/entities';

import {
  exportFileName,
  isResetConfirmed,
  MONTH_START_DAYS,
  profileToFormValues,
  serializeExport,
  validateProfileForm,
} from './settings-view';

describe('restaurar dados de exemplo', () => {
  it('só confirma com a palavra exata (sem diferenciar maiúsculas e espaços nas pontas)', () => {
    expect(isResetConfirmed('RESTAURAR')).toBe(true);
    expect(isResetConfirmed('  restaurar ')).toBe(true);
    expect(isResetConfirmed('')).toBe(false);
    expect(isResetConfirmed('restaura')).toBe(false);
    expect(isResetConfirmed('restaurar agora')).toBe(false);
  });
});

describe('exportar', () => {
  it('nome do arquivo leva a data', () => {
    expect(exportFileName('2026-12-11')).toBe('focus-na-grana-2026-12-11.json');
  });

  it('JSON traz o app, o momento e os dados, e volta igual', () => {
    const data = { categories: [], settings: { displayName: 'Ana' } } as unknown as AppData;
    const text = serializeExport(data, '2026-12-11T10:00:00.000Z');
    expect(JSON.parse(text)).toEqual({ app: 'Focus na Grana', exportedAt: '2026-12-11T10:00:00.000Z', data });
  });
});

describe('perfil', () => {
  it('nome aparado e dia como número', () => {
    expect(validateProfileForm({ displayName: '  Ana ', monthStartDay: '5' })).toEqual({
      ok: true,
      patch: { displayName: 'Ana', monthStartDay: 5 },
    });
  });

  it('nome vazio e dia fora de 1–28 dão erro no campo', () => {
    const result = validateProfileForm({ displayName: '  ', monthStartDay: '31' });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.displayName).toBe('Informe o nome.');
      expect(result.errors.monthStartDay).toBe('Dia entre 1 e 28.');
    }
  });

  it('settings vira valores do formulário', () => {
    const settings = {
      theme: 'system',
      monthStartDay: 10,
      reducedMotion: false,
      mascotEnabled: true,
      tipsFrequency: 'normal',
      displayName: 'Bia',
    } as const;
    expect(profileToFormValues(settings)).toEqual({ displayName: 'Bia', monthStartDay: '10' });
  });
});

describe('dia de início do mês', () => {
  it('oferece de 1 a 28', () => {
    expect(MONTH_START_DAYS[0]).toBe(1);
    expect(MONTH_START_DAYS.at(-1)).toBe(28);
    expect(MONTH_START_DAYS).toHaveLength(28);
  });
});
