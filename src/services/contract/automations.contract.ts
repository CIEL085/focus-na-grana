/** Automações (`services.automations`): configurações, dicas do Fox por IA e importação de extrato. */
import { expect, it } from 'vitest';

import { NotFoundError, ValidationError } from '../errors';
import { contractDescribe as describe, svc } from './runtime';

const unknownId = () => crypto.randomUUID();

describe('automações: configurações', () => {
  it('lê as configurações (a pessoa nova ainda não tem linha: vem tudo no padrão)', async () => {
    const s = await svc.automations.getSettings();
    expect(s.leadDays).toBeGreaterThanOrEqual(0);
    expect(s.leadDays).toBeLessThanOrEqual(30);
    expect(s.alertHour).toBeGreaterThanOrEqual(0);
    expect(s.alertHour).toBeLessThanOrEqual(23);
    for (const flag of [s.emailEnabled, s.telegramEnabled, s.alertsEnabled, s.aiTipsEnabled, s.yieldEnabled]) {
      expect(typeof flag).toBe('boolean');
    }
  });

  it('grava e mescla: campos que não vieram no patch continuam como estavam', async () => {
    await svc.automations.updateSettings({
      alertsEnabled: true,
      emailEnabled: true,
      leadDays: 5,
      alertHour: 9,
      aiTipsEnabled: false,
      yieldEnabled: false,
    });
    const after = await svc.automations.updateSettings({ leadDays: 7 });
    expect(after).toMatchObject({
      alertsEnabled: true,
      emailEnabled: true,
      leadDays: 7,
      alertHour: 9,
      aiTipsEnabled: false,
    });
    expect(await svc.automations.getSettings()).toEqual(after);
  });

  it('Telegram: ligar exige o número do chat, que só aceita dígitos', async () => {
    await svc.automations.updateSettings({ telegramEnabled: false, telegramChatId: null });
    const missing = await svc.automations.updateSettings({ telegramEnabled: true }).catch((e: unknown) => e);
    expect(missing).toBeInstanceOf(ValidationError);
    expect((missing as ValidationError).issues[0]?.path).toBe('telegramChatId');
    await expect(svc.automations.updateSettings({ telegramChatId: 'abc' })).rejects.toBeInstanceOf(ValidationError);

    const on = await svc.automations.updateSettings({ telegramEnabled: true, telegramChatId: '-1001234567890' });
    expect(on).toMatchObject({ telegramEnabled: true, telegramChatId: '-1001234567890' });

    // Apagar o chat com o Telegram ligado é recusado; desligar junto é aceito.
    await expect(svc.automations.updateSettings({ telegramChatId: null })).rejects.toBeInstanceOf(ValidationError);
    const off = await svc.automations.updateSettings({ telegramEnabled: false, telegramChatId: null });
    expect(off.telegramEnabled).toBe(false);
    expect(off.telegramChatId).toBeUndefined();
  });

  it('antecedência de 0 a 30 dias e hora de 0 a 23; um patch inválido não grava nada', async () => {
    const before = await svc.automations.updateSettings({ leadDays: 4, alertHour: 6 });
    for (const bad of [{ leadDays: 31 }, { leadDays: -1 }, { leadDays: 1.5 }, { alertHour: 24 }, { alertHour: -1 }]) {
      await expect(svc.automations.updateSettings(bad)).rejects.toBeInstanceOf(ValidationError);
    }
    // Um campo válido junto de um inválido: nada entra.
    await expect(
      svc.automations.updateSettings({ alertsEnabled: !before.alertsEnabled, leadDays: 99 }),
    ).rejects.toBeInstanceOf(ValidationError);
    expect(await svc.automations.getSettings()).toEqual(before);
  });
});

describe('automações: dicas do Fox por IA e extrato', () => {
  it('lista as dicas por IA (vazio é normal: elas vêm do servidor) e recusa marcar uma que não existe', async () => {
    const messages = await svc.automations.listFoxMessages();
    expect(Array.isArray(messages)).toBe(true);
    for (const m of messages) {
      expect(m.title.length).toBeGreaterThan(0);
      expect(Date.parse(m.expiresAt)).toBeGreaterThan(Date.now());
    }
    await expect(svc.automations.markFoxMessageRead(unknownId())).rejects.toBeInstanceOf(NotFoundError);
  });

  it('sem importações a lista vem vazia; importação inexistente é NotFoundError', async () => {
    expect(await svc.automations.listImportJobs()).toEqual([]);
    expect(await svc.automations.listImportRows(unknownId())).toEqual([]);
    await expect(svc.automations.getImportJob(unknownId())).rejects.toBeInstanceOf(NotFoundError);
    await expect(svc.automations.confirmImport({ jobId: unknownId(), accountId: unknownId() })).rejects.toBeInstanceOf(
      NotFoundError,
    );
  });
});
