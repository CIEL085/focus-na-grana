import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Kbd,
} from '@/components/ui';

interface QuickAddDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** Lançamento rápido (§4.4). Por enquanto só avisa que vem aí; o formulário chega na Etapa 3. */
export function QuickAddDialog({ open, onOpenChange }: QuickAddDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle>Lançamento rápido — em breve</DialogTitle>
          <DialogDescription>
            Daqui a pouco você vai lançar gastos, ganhos e compras no cartão por aqui, sem sair da tela em que está.
          </DialogDescription>
        </DialogHeader>
        <p className="text-muted hidden items-center gap-1.5 text-sm sm:flex">
          Atalho de teclado: <Kbd>N</Kbd>
        </p>
        <DialogFooter>
          <Button
            onClick={() => {
              onOpenChange(false);
            }}
          >
            Entendi
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
