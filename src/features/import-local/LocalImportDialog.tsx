import { CloudUpload, Trash2 } from 'lucide-react';
import { useState } from 'react';

import { FOX_POSES } from '@/components/mascot/fox-poses';
import {
  Button,
  Dialog,
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  toast,
} from '@/components/ui';
import { ResponsiveDialogContent } from '@/features/cards/ResponsiveDialogContent';
import { ErrorBox } from '@/features/customize/ErrorBox';
import { clearLocalData, describeLocalData, type LocalData } from '@/services/local-data';
import { useImportAppData } from '@/services/queries';
import { useMascot } from '@/stores/mascot';

import { importErrorMessage } from './import-messages';

type Step = 'ask' | 'done';

/**
 * Convite do Fox para enviar os dados deste navegador (Fase 1) para a conta. Só envia com o "sim" da pessoa; depois
 * oferece apagar a cópia local. `onDismiss` é o "agora não" (quem abriu decide se lembra disso).
 */
export function LocalImportDialog({
  open,
  onOpenChange,
  found,
  onDismiss,
  onCleared,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  found: LocalData;
  onDismiss?: () => void;
  onCleared?: () => void;
}) {
  const importData = useImportAppData();
  const { reactTo } = useMascot();
  const [step, setStep] = useState<Step>('ask');
  const [error, setError] = useState<string | null>(null);
  const what = describeLocalData(found.summary);

  async function send() {
    setError(null);
    try {
      await importData.mutateAsync(found.data);
      setStep('done');
      reactTo('celebrate', 'Pronto! Seus dados já estão na sua conta.');
    } catch (e) {
      setError(importErrorMessage(e));
    }
  }

  function removeCopy() {
    clearLocalData();
    onCleared?.();
    toast({ tone: 'success', title: 'Cópia apagada', description: 'Os dados saíram deste navegador.' });
    onOpenChange(false);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          setError(null);
          if (step === 'done') setStep('ask');
        }
        onOpenChange(next);
      }}
    >
      <ResponsiveDialogContent size="sm">
        <div className="grid gap-4">
          <img
            src={step === 'done' ? FOX_POSES.celebrate : FOX_POSES.wave}
            alt=""
            width={96}
            height={96}
            className="mx-auto size-24 object-contain"
          />
          {step === 'ask' ? (
            <>
              <DialogHeader>
                <DialogTitle>Achei dados deste navegador</DialogTitle>
                <DialogDescription>
                  Encontrei {what} guardados aqui, da época em que o app só funcionava neste navegador. Quer enviar tudo
                  para a sua conta? Só envio se você disser que sim, e nada é apagado agora.
                </DialogDescription>
              </DialogHeader>
              <p className="text-muted text-xs leading-relaxed">
                A conta precisa estar vazia (sem contas, cartões nem lançamentos). O envio é tudo ou nada: se algo
                falhar, nada é gravado.
              </p>
              <ErrorBox message={error} />
              <DialogFooter>
                {onDismiss ? (
                  <DialogClose asChild>
                    <Button variant="ghost" onClick={onDismiss}>
                      Agora não
                    </Button>
                  </DialogClose>
                ) : (
                  <DialogClose asChild>
                    <Button variant="ghost">Cancelar</Button>
                  </DialogClose>
                )}
                <Button icon={<CloudUpload />} loading={importData.isPending} onClick={() => void send()}>
                  Enviar para a minha conta
                </Button>
              </DialogFooter>
            </>
          ) : (
            <>
              <DialogHeader>
                <DialogTitle>Tudo na sua conta!</DialogTitle>
                <DialogDescription>
                  Enviei {what}. Agora eles aparecem em qualquer aparelho em que você entrar. Quer apagar a cópia que
                  ficou neste navegador? Dá para manter também; ela só ocupa espaço.
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <DialogClose asChild>
                  <Button variant="ghost">Manter a cópia</Button>
                </DialogClose>
                <Button variant="danger" icon={<Trash2 />} onClick={removeCopy}>
                  Apagar a cópia
                </Button>
              </DialogFooter>
            </>
          )}
        </div>
      </ResponsiveDialogContent>
    </Dialog>
  );
}
