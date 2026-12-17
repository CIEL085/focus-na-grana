import { LogOut, Trash2 } from 'lucide-react';
import { useId, useState } from 'react';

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
} from '@/components/ui';
import { ResponsiveDialogContent } from '@/features/cards/ResponsiveDialogContent';
import { ErrorBox } from '@/features/customize/ErrorBox';
import { getSupabase } from '@/services/api/client';

import { useAuth } from './auth-context';
import { DELETE_CONFIRM_WORD, isDeleteConfirmed } from './auth-logic';

/** Seção "Conta" das Configurações (só no modo api): e-mail logado, sair e excluir a conta. */
export function AccountSection() {
  const { user, signOut } = useAuth();
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);

  async function onSignOut() {
    setLeaving(true);
    try {
      await signOut(); // o guard leva para /entrar
    } catch {
      setLeaving(false);
      toast({ tone: 'danger', title: 'Não deu para sair agora', description: 'Tente de novo em instantes.' });
    }
  }

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1 basis-64">
          <p className="font-medium">Você entrou como</p>
          <p className="text-muted text-sm break-all">{user?.email ?? 'Conta sem e-mail'}</p>
        </div>
        <Button variant="secondary" icon={<LogOut />} loading={leaving} onClick={() => void onSignOut()}>
          Sair
        </Button>
      </div>
      <div className="border-border border-t" />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1 basis-64">
          <p className="font-medium">Excluir minha conta</p>
          <p className="text-muted text-sm">
            Apaga a conta e todos os seus dados, de todos os aparelhos. Exporte antes se quiser guardar uma cópia.
          </p>
        </div>
        <Button
          variant="danger"
          icon={<Trash2 />}
          onClick={() => {
            setDeleteOpen(true);
          }}
        >
          Excluir…
        </Button>
      </div>
      <DeleteAccountDialog open={deleteOpen} onOpenChange={setDeleteOpen} />
    </div>
  );
}

function DeleteAccountDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { signOut, user } = useAuth();
  const inputId = useId();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const confirmed = isDeleteConfirmed(text);

  async function confirm() {
    if (!confirmed) return;
    setBusy(true);
    setError(null);
    const supabase = getSupabase();
    // Os extratos ficam no Storage, fora do alcance do `delete from auth.users`: apaga a pasta antes (LGPD).
    if (user) {
      const folder = supabase.storage.from('extratos');
      const { data: files } = await folder.list(user.id, { limit: 1000 });
      if (files?.length) await folder.remove(files.map((f) => `${user.id}/${f.name}`));
    }
    const { error: rpcError } = await supabase.rpc('delete_account');
    if (rpcError) {
      setBusy(false);
      setError('Não deu para excluir agora. Sua conta continua como estava; tente de novo em instantes.');
      toast({ tone: 'danger', title: 'Conta não excluída', description: 'Tente de novo em instantes.' });
      return;
    }
    toast({ tone: 'success', title: 'Conta excluída', description: 'Seus dados foram apagados. Até a próxima!' });
    try {
      await signOut(); // a conta já não existe: encerra a sessão local e o guard leva para /entrar
    } catch {
      /* sessão local some sozinha no próximo refresh; a conta já foi apagada */
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (busy) return;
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
            <DialogTitle>Excluir sua conta?</DialogTitle>
            <DialogDescription>
              Todos os seus dados somem de vez: contas, cartões, lançamentos, metas e o que mais você cadastrou. Não dá
              para desfazer.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2">
            <label htmlFor={inputId} className="text-sm font-medium">
              Para confirmar, digite <span className="font-mono font-semibold">{DELETE_CONFIRM_WORD}</span>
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
              <Button variant="ghost" disabled={busy}>
                Cancelar
              </Button>
            </DialogClose>
            <Button type="submit" variant="danger" disabled={!confirmed} loading={busy}>
              Excluir conta
            </Button>
          </DialogFooter>
        </form>
      </ResponsiveDialogContent>
    </Dialog>
  );
}
