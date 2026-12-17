import {
  Archive,
  ArchiveRestore,
  ArrowLeftRight,
  FileSpreadsheet,
  MoreHorizontal,
  Pencil,
  Plus,
  Scale,
} from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { Area, AreaChart, ResponsiveContainer, Tooltip, XAxis, YAxis, type TooltipContentProps } from 'recharts';

import { FOX_POSES } from '@/components/mascot/fox-poses';
import {
  Badge,
  Button,
  Card,
  CardContent,
  cn,
  CountUp,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  EmptyState,
  IconButton,
  PageHeader,
  Skeleton,
  Stagger,
  StaggerItem,
  toast,
} from '@/components/ui';
import { LoadError } from '@/features/cards/card-bits';
import { EntityIcon } from '@/features/transactions/EntityIcon';
import { formatDate, monthLabel, todayISO } from '@/lib/dates';
import { formatBRL, formatBRLCompact } from '@/lib/money';
import { isApiMode } from '@/services/config';
import { ServiceError } from '@/services/errors';
import { useAccountBalances, useArchiveAccount, useUnarchiveAccount, useWalletLedger } from '@/services/queries';
import type { AccountWithBalance } from '@/services/types';
import { usePeriod } from '@/stores/period';
import { useReducedMotionEffective } from '@/stores/ui-preferences';
import type { Account } from '@/types/entities';

import { AccountFormDialog, AdjustBalanceDialog, TransferDialog } from './WalletDialogs';
import { ACCOUNT_TYPE_LABEL, walletOpening, walletSeries, type WalletPoint } from './wallet-view';

/** /carteira (§4.6.1): saldo de cada conta, total da carteira e a evolução dele no mês. */
export function WalletPage() {
  const balances = useAccountBalances({ includeArchived: true });
  const [accountForm, setAccountForm] = useState<Account | 'new' | null>(null);
  const [adjusting, setAdjusting] = useState<AccountWithBalance | null>(null);
  const [transferOpen, setTransferOpen] = useState(false);
  const archive = useArchiveAccount();
  const unarchive = useUnarchiveAccount();

  const all = balances.data ?? [];
  const active = all.filter((a) => !a.archived);
  const archived = all.filter((a) => a.archived);
  const total = active.filter((a) => a.includeInWallet).reduce((sum, a) => sum + a.balance, 0);

  const toggleArchive = async (account: AccountWithBalance) => {
    try {
      if (account.archived) await unarchive.mutateAsync(account.id);
      else await archive.mutateAsync(account.id);
      toast({
        tone: 'success',
        title: account.archived ? 'Conta reativada' : 'Conta arquivada',
        description: account.archived
          ? account.name
          : `${account.name} saiu da carteira, mas o histórico continua aqui.`,
      });
    } catch (e) {
      toast({
        tone: 'danger',
        title: 'Não deu certo',
        description: e instanceof ServiceError ? e.message : 'Tente de novo.',
      });
    }
  };

  let body;
  if (balances.isPending) {
    body = (
      <div aria-busy className="flex flex-col gap-6">
        <span className="sr-only">Carregando sua carteira…</span>
        <Skeleton className="rounded-card h-64" />
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <Skeleton className="rounded-card h-36" />
          <Skeleton className="rounded-card h-36" />
          <Skeleton className="rounded-card h-36" />
        </div>
      </div>
    );
  } else if (balances.isError) {
    body = <LoadError what="sua carteira" onRetry={() => void balances.refetch()} />;
  } else if (active.length === 0 && archived.length === 0) {
    body = (
      <EmptyState
        illustration={<img src={FOX_POSES.sleeping} alt="" className="w-40" />}
        title="Sua carteira ainda está vazia"
        description="Cadastre a conta do banco, a poupança ou o dinheiro em espécie para eu somar quanto você tem disponível."
        action={
          <Button
            icon={<Plus />}
            onClick={() => {
              setAccountForm('new');
            }}
          >
            Cadastrar primeira conta
          </Button>
        }
      />
    );
  } else {
    body = (
      <>
        <WalletTotal total={total} accounts={active} />
        <section aria-labelledby="contas" className="flex flex-col gap-4">
          <h2 id="contas" className="font-display text-lg font-semibold">
            Contas
          </h2>
          <Stagger className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {active.map((account) => (
              <StaggerItem key={account.id}>
                <AccountCard
                  account={account}
                  onEdit={() => {
                    setAccountForm(account);
                  }}
                  onAdjust={() => {
                    setAdjusting(account);
                  }}
                  onArchive={() => void toggleArchive(account)}
                />
              </StaggerItem>
            ))}
          </Stagger>
        </section>
        {archived.length > 0 ? (
          <section aria-labelledby="arquivadas" className="flex flex-col gap-3">
            <h2 id="arquivadas" className="text-muted text-sm font-semibold">
              Arquivadas
            </h2>
            <ul className="flex flex-col gap-2">
              {archived.map((account) => (
                <li key={account.id}>
                  <Card className="flex items-center gap-3 px-4 py-3">
                    <EntityIcon icon={account.icon} color={account.color} size="sm" />
                    <span className="min-w-0 flex-1 truncate text-sm">{account.name}</span>
                    <span className="tabular text-muted text-sm">{formatBRL(account.balance)}</span>
                    <Button
                      size="sm"
                      variant="ghost"
                      icon={<ArchiveRestore />}
                      onClick={() => void toggleArchive(account)}
                    >
                      Reativar
                    </Button>
                  </Card>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Carteira"
        description="Quanto você tem disponível agora, conta por conta. Compras no crédito só saem daqui quando a fatura é paga."
        actions={
          <>
            {isApiMode ? (
              <Button variant="ghost" icon={<FileSpreadsheet />} asChild>
                <Link to="/importar-extrato">Importar extrato</Link>
              </Button>
            ) : null}
            <Button
              variant="secondary"
              icon={<ArrowLeftRight />}
              disabled={active.length < 2}
              onClick={() => {
                setTransferOpen(true);
              }}
            >
              Transferir
            </Button>
            <Button
              icon={<Plus />}
              onClick={() => {
                setAccountForm('new');
              }}
            >
              Nova conta
            </Button>
          </>
        }
      />
      {body}
      <AccountFormDialog
        account={accountForm}
        onOpenChange={(open) => {
          if (!open) setAccountForm(null);
        }}
      />
      <AdjustBalanceDialog
        account={adjusting}
        onOpenChange={(open) => {
          if (!open) setAdjusting(null);
        }}
      />
      <TransferDialog open={transferOpen} onOpenChange={setTransferOpen} accounts={active} />
    </div>
  );
}

function WalletTotal({ total, accounts }: { total: number; accounts: AccountWithBalance[] }) {
  const month = usePeriod((s) => s.month);
  const ledger = useWalletLedger();
  const today = todayISO();
  const series = ledger.data ? walletSeries(accounts, ledger.data, month, today) : [];
  const opening = ledger.data ? walletOpening(accounts, ledger.data, month, today) : 0;
  const last = series.at(-1);
  // Parte do saldo de abertura (fim do mês anterior): o que entrou ou saiu no dia 1º também conta.
  const change = last ? last.total - opening : 0;

  return (
    <Card>
      <CardContent className="grid gap-6 lg:grid-cols-[18rem_minmax(0,1fr)] lg:items-center">
        <div className="flex flex-col gap-1">
          <p className="text-muted text-sm">Total na carteira hoje</p>
          <CountUp
            value={total}
            format={formatBRL}
            className={cn('font-display tabular text-4xl font-semibold', total < 0 && 'text-danger-text')}
          />
          <p className="text-muted text-xs">Soma das contas marcadas para entrar na carteira.</p>
        </div>
        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium">Evolução em {monthLabel(month)}</p>
          {ledger.isPending ? (
            <Skeleton className="h-40" />
          ) : ledger.isError ? (
            <p className="text-danger-text text-sm">Não conseguimos montar o gráfico agora.</p>
          ) : series.length === 0 ? (
            <p className="text-muted text-sm">Mês futuro: a evolução aparece quando ele chegar.</p>
          ) : (
            <>
              <WalletChart series={series} />
              {last ? (
                <p className="text-muted text-sm">
                  Início do mês: <span className="text-primary tabular font-medium">{formatBRL(opening)}</span> ·{' '}
                  {formatDate(last.date, "d 'de' MMM")}:{' '}
                  <span className="text-primary tabular font-medium">{formatBRL(last.total)}</span>
                  {change === 0 ? null : (
                    <span
                      className={cn('tabular ml-1 font-medium', change > 0 ? 'text-success-text' : 'text-danger-text')}
                    >
                      ({change > 0 ? '+' : '−'}
                      {formatBRL(Math.abs(change))} no mês)
                    </span>
                  )}
                </p>
              ) : null}
              <p className="text-muted text-xs">
                O histórico usa a data de cada lançamento: uma conta paga depois do vencimento aparece no dia do
                vencimento.
              </p>
            </>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

function WalletChart({ series }: { series: WalletPoint[] }) {
  const reduced = useReducedMotionEffective();
  return (
    <div aria-hidden className="h-40">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={series} margin={{ top: 12, right: 8, bottom: 0, left: 0 }}>
          <defs>
            <linearGradient id="carteira-area" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--brand-500)" stopOpacity={0.35} />
              <stop offset="100%" stopColor="var(--brand-500)" stopOpacity={0} />
            </linearGradient>
          </defs>
          <XAxis
            dataKey="date"
            tickLine={false}
            axisLine={false}
            minTickGap={24}
            tick={{ fill: 'var(--text-muted)', fontSize: 12 }}
            tickFormatter={(d: string) => d.slice(8)}
          />
          <YAxis
            width={96}
            tickCount={4}
            tickLine={false}
            axisLine={false}
            tick={{ fill: 'var(--text-muted)', fontSize: 12 }}
            tickFormatter={(v: number) => formatBRLCompact(v)}
            domain={['auto', 'auto']}
          />
          <Tooltip
            cursor={{ stroke: 'var(--border)' }}
            content={(props: TooltipContentProps) => <PointTooltip {...props} />}
          />
          <Area
            type="monotone"
            dataKey="total"
            stroke="var(--brand-500)"
            strokeWidth={2}
            fill="url(#carteira-area)"
            isAnimationActive={!reduced}
            animationDuration={400}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

function PointTooltip({ active, payload }: TooltipContentProps) {
  const point = payload[0]?.payload as WalletPoint | undefined;
  if (!active || !point) return null;
  return (
    <div className="rounded-input border-border bg-elevated shadow-elevated border px-3 py-2 text-sm">
      <p className="text-muted">{formatDate(point.date, "d 'de' MMM")}</p>
      <p className="tabular font-medium">{formatBRL(point.total)}</p>
    </div>
  );
}

function AccountCard({
  account,
  onEdit,
  onAdjust,
  onArchive,
}: {
  account: AccountWithBalance;
  onEdit: () => void;
  onAdjust: () => void;
  onArchive: () => void;
}) {
  return (
    <Card className="relative h-full overflow-hidden">
      <span aria-hidden className="absolute inset-x-0 top-0 h-1" style={{ backgroundColor: account.color }} />
      <CardContent className="flex h-full flex-col gap-4">
        <div className="flex items-start gap-3">
          <EntityIcon icon={account.icon} color={account.color} />
          <div className="min-w-0 flex-1">
            <h3 className="truncate font-medium">{account.name}</h3>
            <p className="text-muted truncate text-xs">
              {ACCOUNT_TYPE_LABEL[account.type]}
              {account.institution ? ` · ${account.institution}` : ''}
            </p>
          </div>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <IconButton label={`Ações de ${account.name}`} size="sm">
                <MoreHorizontal />
              </IconButton>
            </DropdownMenuTrigger>
            <DropdownMenuContent>
              <DropdownMenuItem onSelect={onAdjust}>
                <Scale /> Ajustar saldo
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={onEdit}>
                <Pencil /> Editar
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={onArchive}>
                <Archive /> Arquivar
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        <div className="mt-auto flex flex-wrap items-end justify-between gap-2">
          <p className={cn('font-display tabular text-2xl font-semibold', account.balance < 0 && 'text-danger-text')}>
            {formatBRL(account.balance)}
          </p>
          {account.includeInWallet ? null : <Badge>Fora da carteira</Badge>}
        </div>
      </CardContent>
    </Card>
  );
}
