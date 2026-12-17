/**
 * Avisa quando os dados mudaram por fora (outra aba, automação do N8N). Aqui é um **no-op documentado**: o
 * Realtime de verdade é implementado pelo agente `sync` (`realtime-channel.ts`) e quem integra troca esta ligação.
 * Sem ele, a tela só atualiza depois das próprias gravações e ao recarregar.
 */
export const subscribeToApiChanges: (onChange: () => void) => () => void = () => () => undefined;
