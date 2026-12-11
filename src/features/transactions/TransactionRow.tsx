import { CircleCheck, MoreHorizontal, Pencil, Trash2, Undo2 } from 'lucide-react';

import {
  Badge,
  cn,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  IconButton,
} from '@/components/ui';
import { formatDate } from '@/lib/dates';
import { formatBRL } from '@/lib/money';
import type { Transaction } from '@/types/entities';

import { EntityIcon } from './EntityIcon';
import { paymentText, type Lookups } from './lookups';
import { canMarkPaid, installmentLabel, statusMeta } from './transaction-view';

interface TransactionRowProps {
  tx: Transaction;
  lookups: Lookups;
  /** Mostra a data na linha (listas que não agrupam por dia). */
  showDate?: boolean;
  onEdit: (tx: Transaction) => void;
  onRemove: (tx: Transaction) => void;
  onMarkPaid?: ((tx: Transaction) => void) | undefined;
  onMarkPending?: ((tx: Transaction) => void) | undefined;
}

/**
 * Linha de lançamento: no celular é um card (ícone, descrição, valor e detalhes embaixo); a partir de `lg`
 * vira linha de tabela com colunas alinhadas ao cabeçalho de `TransactionListHeader`.
 */
export function TransactionRow({
  tx,
  lookups,
  showDate = false,
  onEdit,
  onRemove,
  onMarkPaid,
  onMarkPending,
}: TransactionRowProps) {
  const category = lookups.categories.get(tx.categoryId);
  const status = statusMeta(tx);
  const tags = tx.tagIds.flatMap((id) => lookups.tags.get(id) ?? []);
  const parcel = installmentLabel(tx);
  const income = tx.kind === 'income';

  return (
    <li className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-4 py-3 lg:grid-cols-[auto_minmax(0,2fr)_minmax(0,1.2fr)_minmax(0,1.2fr)_7rem_8rem_2.5rem]">
      <EntityIcon icon={category?.icon ?? ''} color={category?.color ?? 'var(--text-muted)'} />
      <div className="min-w-0">
        <p className="truncate font-medium">
          {tx.description}
          {parcel ? <span className="text-muted tabular ml-1.5 text-xs font-normal">{parcel}</span> : null}
        </p>
        <p className="text-muted truncate text-xs">
          {showDate ? `${formatDate(tx.date, 'dd/MM')} · ` : ''}
          <span className="lg:hidden">{category?.name ?? 'Sem categoria'} · </span>
          {tags.length > 0 ? (
            tags.map((t) => `#${t.name}`).join(' ')
          ) : (
            <span className="lg:hidden">{paymentText(tx, lookups)}</span>
          )}
        </p>
      </div>
      <p className={cn('tabular text-right font-semibold lg:order-last lg:hidden', income && 'text-success-text')}>
        {income ? '+' : ''}
        {formatBRL(tx.amount)}
      </p>

      <p className="text-muted hidden truncate text-sm lg:block">{category?.name ?? 'Sem categoria'}</p>
      <p className="text-muted hidden truncate text-sm lg:block">{paymentText(tx, lookups)}</p>

      <div className="col-start-2 flex items-center gap-2 lg:col-start-auto">
        <Badge tone={status.tone}>{status.label}</Badge>
      </div>
      <p className={cn('tabular hidden text-right font-semibold lg:block', income && 'text-success-text')}>
        {income ? '+' : ''}
        {formatBRL(tx.amount)}
      </p>

      <div className="col-start-3 row-start-2 justify-self-end lg:col-start-auto lg:row-start-auto">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <IconButton label={`Ações de ${tx.description}`} size="sm">
              <MoreHorizontal />
            </IconButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            {onMarkPaid && canMarkPaid(tx) ? (
              <DropdownMenuItem
                onSelect={() => {
                  onMarkPaid(tx);
                }}
              >
                <CircleCheck /> {income ? 'Marcar como recebido' : 'Marcar como pago'}
              </DropdownMenuItem>
            ) : null}
            {onMarkPending && tx.status === 'paid' && tx.paymentMethod !== 'credit' ? (
              <DropdownMenuItem
                onSelect={() => {
                  onMarkPending(tx);
                }}
              >
                <Undo2 /> {income ? 'Ainda não recebi' : 'Ainda não paguei'}
              </DropdownMenuItem>
            ) : null}
            <DropdownMenuItem
              onSelect={() => {
                onEdit(tx);
              }}
            >
              <Pencil /> Editar
            </DropdownMenuItem>
            <DropdownMenuItem
              destructive
              onSelect={() => {
                onRemove(tx);
              }}
            >
              <Trash2 /> Excluir
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </li>
  );
}

/** Cabeçalho das colunas (só a partir de `lg`, onde a lista vira tabela). */
export function TransactionListHeader() {
  return (
    <div
      aria-hidden
      className="text-muted hidden grid-cols-[auto_minmax(0,2fr)_minmax(0,1.2fr)_minmax(0,1.2fr)_7rem_8rem_2.5rem] gap-x-3 px-4 pb-2 text-xs font-medium lg:grid"
    >
      <span className="w-9" />
      <span>Descrição</span>
      <span>Categoria</span>
      <span>Pagamento</span>
      <span>Status</span>
      <span className="text-right">Valor</span>
      <span />
    </div>
  );
}
