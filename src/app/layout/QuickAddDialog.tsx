import { TransactionFormDialog } from '@/features/transactions/TransactionFormDialog';

interface QuickAddDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** Lançamento rápido (§4.4): atalho N e botão flutuante abrem o formulário único, escolhendo gasto/fixa/ganho. */
export function QuickAddDialog({ open, onOpenChange }: QuickAddDialogProps) {
  return <TransactionFormDialog open={open} onOpenChange={onOpenChange} allowKindChange />;
}
