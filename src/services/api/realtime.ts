/**
 * Avisa quando os dados mudaram por fora (outra aba, outro aparelho, automação do N8N): Realtime do Supabase,
 * implementado em `realtime-channel.ts` (agente `sync`).
 */
export { subscribeToRealtimeChanges as subscribeToApiChanges } from './realtime-channel';
