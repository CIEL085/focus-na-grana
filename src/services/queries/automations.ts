/** Automações do servidor: configurações dos alertas, dicas do Fox por IA e importação de extrato. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type {
  ConfirmImportInput,
  ImportJob,
  ImportRow,
  ImportRowPatch,
  NotificationSettingsUpdate,
} from '@/types/automations';

import { services } from '../index';
import type { StartImportInput } from '../types';
import { invalidateMoney, queryKeys } from './keys';
import { requireId } from './util';

/** Intervalo do acompanhamento do status da importação (o Realtime já avisa; isto é a rede de segurança). */
export const IMPORT_POLL_MS = 3000;

export const isImportInProgress = (job: Pick<ImportJob, 'status'> | undefined): boolean =>
  job?.status === 'pending' || job?.status === 'processing';

export function useNotificationSettings() {
  return useQuery({ queryKey: queryKeys.automations.settings, queryFn: () => services.automations.getSettings() });
}

export function useUpdateNotificationSettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (patch: NotificationSettingsUpdate) => services.automations.updateSettings(patch),
    onSuccess: (settings) => {
      queryClient.setQueryData(queryKeys.automations.settings, settings);
    },
  });
}

/** Dicas do Fox geradas por IA e ainda válidas (a tela de dicas mostra todas; o Fox só fala as não lidas). */
export function useFoxMessages() {
  return useQuery({
    queryKey: queryKeys.automations.foxMessages,
    queryFn: () => services.automations.listFoxMessages(),
  });
}

export function useMarkFoxMessageRead() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => services.automations.markFoxMessageRead(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.automations.foxMessages }),
  });
}

export function useImportJobs() {
  return useQuery({
    queryKey: queryKeys.automations.importJobs,
    queryFn: () => services.automations.listImportJobs(),
    refetchInterval: (query) => (query.state.data?.some(isImportInProgress) ? IMPORT_POLL_MS : false),
  });
}

/** Uma importação. Enquanto está na fila ou sendo lida, consulta de tempos em tempos. */
export function useImportJob(id: string | undefined) {
  return useQuery({
    queryKey: queryKeys.automations.importJob(id ?? ''),
    queryFn: () => services.automations.getImportJob(requireId(id)),
    enabled: id !== undefined,
    refetchInterval: (query) => (isImportInProgress(query.state.data) ? IMPORT_POLL_MS : false),
  });
}

export function useImportRows(jobId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: queryKeys.automations.importRows(jobId ?? ''),
    queryFn: () => services.automations.listImportRows(requireId(jobId)),
    enabled: jobId !== undefined && enabled,
  });
}

export function useStartImport() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: StartImportInput) => services.automations.startImport(input),
    onSuccess: (job) => {
      queryClient.setQueryData(queryKeys.automations.importJob(job.id), job);
      return queryClient.invalidateQueries({ queryKey: queryKeys.automations.importJobs });
    },
  });
}

export function useRetryImport() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => services.automations.retryImport(id),
    onSuccess: (job) => {
      queryClient.setQueryData(queryKeys.automations.importJob(job.id), job);
      return queryClient.invalidateQueries({ queryKey: queryKeys.automations.importJobs });
    },
  });
}

export function useRemoveImport() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => services.automations.removeImport(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.automations.all }),
  });
}

/** Ajusta categoria, descrição ou "entra na importação" de uma linha; a lista da tela já recebe o resultado. */
export function useUpdateImportRow(jobId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: ImportRowPatch }) =>
      services.automations.updateImportRow(id, patch),
    onSuccess: (row) => {
      queryClient.setQueryData<ImportRow[]>(queryKeys.automations.importRows(jobId), (rows) =>
        rows?.map((r) => (r.id === row.id ? row : r)),
      );
    },
  });
}

export function useSetImportRowsSelected(jobId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (selected: boolean) => services.automations.setImportRowsSelected(jobId, selected),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.automations.importRows(jobId) }),
  });
}

/** Confirma: as linhas viram lançamentos, então saldos, faturas e relatórios também recarregam. */
export function useConfirmImport() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: ConfirmImportInput) => services.automations.confirmImport(input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.automations.all });
      await invalidateMoney(queryClient);
    },
  });
}
