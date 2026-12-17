import { useQueryClient } from '@tanstack/react-query';
import { CloudUpload, Download, FileSpreadsheet, RotateCcw } from 'lucide-react';
import { useId, useState } from 'react';
import { Link } from 'react-router';

import {
  Button,
  Dialog,
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  toast,
  useTheme,
} from '@/components/ui';
import { ResponsiveDialogContent } from '@/features/cards/ResponsiveDialogContent';
import { ErrorBox } from '@/features/customize/ErrorBox';
import { LocalImportDialog } from '@/features/import-local/LocalImportDialog';
import { detectLocalData, type LocalData } from '@/services/local-data';
import { todayISO } from '@/lib/dates';
// shortcut: restaurar o seed só existe no mock; na Fase 2 vira uma operação do serviço (ou some).
import { isApiMode } from '@/services/config';
import { resetMockData } from '@/services/dev';
import { useExportData } from '@/services/queries';
import { useMascot } from '@/stores/mascot';
import { useUiPreferences } from '@/stores/ui-preferences';

import {
  exportFileName,
  isResetConfirmed,
  RESET_CONFIRM_WORD,
  serializeExport,
  withUiPreferences,
} from './settings-view';

/** Gera o arquivo no navegador e dispara o download (nada sai da máquina). */
function downloadText(fileName: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 0);
}

/** Exportar em JSON e restaurar os dados de exemplo (com confirmação forte). */
export function DataSection() {
  const exportData = useExportData();
  const { preference } = useTheme();
  const [confirmOpen, setConfirmOpen] = useState(false);

  async function onExport() {
    try {
      const data = await exportData.mutateAsync();
      const today = todayISO();
      // getState: lê as preferências na hora, sem assinar o store
      const full = withUiPreferences(data, preference, useUiPreferences.getState());
      downloadText(exportFileName(today), serializeExport(full, new Date().toISOString()));
      toast({ tone: 'success', title: 'Dados exportados', description: `Arquivo ${exportFileName(today)} baixado.` });
    } catch {
      toast({ tone: 'danger', title: 'Não deu para exportar agora', description: 'Tente de novo em instantes.' });
    }
  }

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1 basis-64">
          <p className="font-medium">Exportar meus dados</p>
          <p className="text-muted text-sm">
            Baixa um arquivo JSON com tudo o que está no app. Ele é gerado aqui no seu navegador.
          </p>
        </div>
        <Button variant="secondary" icon={<Download />} loading={exportData.isPending} onClick={() => void onExport()}>
          Exportar JSON
        </Button>
      </div>
      {isApiMode ? <ApiDataRows /> : null}
      {isApiMode ? null : (
        <>
          <div className="border-border border-t" />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 flex-1 basis-64">
              <p className="font-medium">Restaurar dados de exemplo</p>
              <p className="text-muted text-sm">
                Apaga o que você cadastrou e volta para os dados fictícios do início. Exporte antes se quiser guardar.
              </p>
            </div>
            <Button
              variant="danger"
              icon={<RotateCcw />}
              onClick={() => {
                setConfirmOpen(true);
              }}
            >
              Restaurar…
            </Button>
          </div>
          <ResetDialog open={confirmOpen} onOpenChange={setConfirmOpen} />
        </>
      )}
    </div>
  );
}

/** Só com conta: enviar os dados que a Fase 1 deixou neste navegador e importar o extrato do banco. */
function ApiDataRows() {
  const [found, setFound] = useState<LocalData | null>(null);
  const [checked, setChecked] = useState(false);
  const [open, setOpen] = useState(false);

  function check() {
    const data = detectLocalData();
    setChecked(true);
    setFound(data);
    if (data) setOpen(true);
  }

  return (
    <>
      <div className="border-border border-t" />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1 basis-64">
          <p className="font-medium">Importar dados deste navegador</p>
          <p className="text-muted text-sm" role="status">
            {checked && found === null
              ? 'Não achei dados seus guardados neste navegador (só os de demonstração, ou nada).'
              : 'Se você usou o app antes da conta, os dados podem estar guardados aqui. Envio só se você confirmar.'}
          </p>
        </div>
        <Button variant="secondary" icon={<CloudUpload />} onClick={check}>
          Procurar e importar
        </Button>
      </div>
      {found ? (
        <LocalImportDialog
          open={open}
          onOpenChange={setOpen}
          found={found}
          onCleared={() => {
            setFound(null);
          }}
        />
      ) : null}
      <div className="border-border border-t" />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1 basis-64">
          <p className="font-medium">Importar extrato do banco</p>
          <p className="text-muted text-sm">
            Envie o CSV ou OFX do seu banco, revise e confirme. Os lançamentos só entram depois da sua revisão.
          </p>
        </div>
        <Button variant="secondary" icon={<FileSpreadsheet />} asChild>
          <Link to="/importar-extrato">Importar extrato</Link>
        </Button>
      </div>
    </>
  );
}

function ResetDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const queryClient = useQueryClient();
  const { reactTo } = useMascot();
  const inputId = useId();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const confirmed = isResetConfirmed(text);

  async function confirm() {
    if (!confirmed) return;
    setBusy(true);
    setError(null);
    try {
      resetMockData();
      await queryClient.invalidateQueries();
      toast({
        tone: 'success',
        title: 'Dados de exemplo restaurados',
        description: 'Tudo pronto para explorar de novo.',
      });
      reactTo('wave', 'Prontinho, começamos do zero com os dados de exemplo!');
      onOpenChange(false);
    } catch {
      setError('Não deu para restaurar agora. Seus dados continuam como estavam; tente de novo em instantes.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          setText('');
          setError(null);
        }
        onOpenChange(next);
      }}
    >
      <ResponsiveDialogContent size="sm">
        <form
          noValidate
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            void confirm();
          }}
        >
          <DialogHeader>
            <DialogTitle>Restaurar os dados de exemplo?</DialogTitle>
            <DialogDescription>
              Contas, cartões, lançamentos, metas, categorias e tags voltam ao início. O que você cadastrou some e não
              dá para desfazer. Suas preferências de tema, animação e do Fox ficam como estão.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2">
            <label htmlFor={inputId} className="text-sm font-medium">
              Para confirmar, digite <span className="font-mono font-semibold">{RESET_CONFIRM_WORD}</span>
            </label>
            <Input
              id={inputId}
              value={text}
              autoComplete="off"
              spellCheck={false}
              onChange={(event) => {
                setText(event.target.value);
              }}
            />
          </div>
          <ErrorBox message={error} />
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="ghost">Cancelar</Button>
            </DialogClose>
            <Button type="submit" variant="danger" disabled={!confirmed} loading={busy}>
              Restaurar dados
            </Button>
          </DialogFooter>
        </form>
      </ResponsiveDialogContent>
    </Dialog>
  );
}
