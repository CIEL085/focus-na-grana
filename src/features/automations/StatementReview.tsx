import { CircleCheck, Info } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router';

import { FOX_POSES } from '@/components/mascot/fox-poses';
import {
  Button,
  Card,
  Checkbox,
  FormField,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
  Switch,
  cn,
  toast,
} from '@/components/ui';
import { LoadError } from '@/features/cards/card-bits';
import { ErrorBox } from '@/features/customize/ErrorBox';
import { messageOf } from '@/features/customize/customize-view';
import { formatDate } from '@/lib/dates';
import { formatBRL } from '@/lib/money';
import {
  useAccounts,
  useCategories,
  useConfirmImport,
  useImportRows,
  useSetImportRowsSelected,
  useUpdateImportRow,
} from '@/services/queries';
import { useMascot } from '@/stores/mascot';
import type { ImportJob, ImportResult, ImportRow } from '@/types/automations';
import type { Category } from '@/types/entities';

import {
  categoriesForRow,
  confirmBlocker,
  effectiveAmount,
  resultText,
  reviewTotalsText,
  summarizeReview,
  validCategoryId,
} from './automations-view';

/** Quantas linhas aparecem de cada vez (o extrato pode ter milhares). */
const PAGE_SIZE = 100;

const PAYMENT_OPTIONS = [
  { value: 'pix', label: 'Pix' },
  { value: 'debit', label: 'Débito' },
  { value: 'cash', label: 'Dinheiro' },
] as const;

/** Revisão das linhas lidas: categoria, desmarcar, conta, inverter sinais. Confirma com a RPC `confirm_import`. */
export function StatementReview({ job }: { job: ImportJob }) {
  const confirmed = job.status === 'confirmed';
  const rows = useImportRows(job.id);
  const categories = useCategories();
  const accounts = useAccounts();
  const [result, setResult] = useState<ImportResult | null>(null);

  if (rows.isPending || categories.isPending || accounts.isPending) {
    return (
      <div aria-busy className="grid gap-3">
        <span className="sr-only">Carregando as linhas do extrato…</span>
        <Skeleton className="rounded-card h-24" />
        <Skeleton className="rounded-card h-64" />
      </div>
    );
  }
  if (rows.isError || categories.isError || accounts.isError) {
    return (
      <LoadError
        what="o extrato"
        onRetry={() => {
          void rows.refetch();
          void categories.refetch();
          void accounts.refetch();
        }}
      />
    );
  }

  if (confirmed || result) {
    return (
      <Card>
        <div role="status" className="flex flex-col items-center gap-3 px-6 py-10 text-center">
          <img src={FOX_POSES.celebrate} alt="" className="w-28" />
          <h2 className="font-display text-lg font-semibold">Extrato importado</h2>
          <p className="text-muted max-w-[46ch] text-sm leading-relaxed">
            {result ? resultText(result) : 'Os lançamentos desta importação já estão na sua conta.'}
          </p>
          <Button asChild>
            <Link to="/variaveis">Ver lançamentos</Link>
          </Button>
        </div>
      </Card>
    );
  }

  return (
    <ReviewForm
      job={job}
      rows={rows.data}
      categories={categories.data}
      accountOptions={accounts.data.map((a) => ({ id: a.id, name: a.name }))}
      onConfirmed={setResult}
    />
  );
}

function ReviewForm({
  job,
  rows,
  categories,
  accountOptions,
  onConfirmed,
}: {
  job: ImportJob;
  rows: ImportRow[];
  categories: Category[];
  accountOptions: { id: string; name: string }[];
  onConfirmed: (result: ImportResult) => void;
}) {
  const updateRow = useUpdateImportRow(job.id);
  const setAll = useSetImportRowsSelected(job.id);
  const confirm = useConfirmImport();
  const { reactTo } = useMascot();
  const [invert, setInvert] = useState(false);
  const [accountId, setAccountId] = useState<string | undefined>(
    accountOptions.find((a) => a.id === job.accountId)?.id ?? accountOptions[0]?.id,
  );
  const [method, setMethod] = useState<'pix' | 'debit' | 'cash'>('pix');
  const [shown, setShown] = useState(PAGE_SIZE);
  const [error, setError] = useState<string | null>(null);

  const summary = useMemo(() => summarizeReview(rows, categories, invert), [rows, categories, invert]);
  const blocker = confirmBlocker(summary, accountId);

  function patch(id: string, change: Parameters<typeof updateRow.mutate>[0]['patch']) {
    updateRow.mutate(
      { id, patch: change },
      {
        onError: (e) => {
          toast({ tone: 'danger', title: 'Não salvei a alteração', description: messageOf(e) });
        },
      },
    );
  }

  async function submit() {
    if (accountId === undefined || blocker !== null) return;
    setError(null);
    try {
      const outcome = await confirm.mutateAsync({
        jobId: job.id,
        accountId,
        paymentMethod: method,
        invertSigns: invert,
      });
      onConfirmed(outcome);
      reactTo('celebrate', 'Extrato importado! Seus lançamentos já estão por aqui.', 5000);
    } catch (e) {
      setError(messageOf(e));
    }
  }

  const visible = rows.slice(0, shown);
  const allSelected = rows.length > 0 && rows.every((r) => r.selected);

  return (
    <div className="grid gap-4">
      <Card className="grid gap-4 p-4 sm:p-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="Conta que recebe os lançamentos" required>
            <Select value={accountId} onValueChange={setAccountId}>
              <SelectTrigger>
                <SelectValue placeholder="Escolha a conta" />
              </SelectTrigger>
              <SelectContent>
                {accountOptions.map((a) => (
                  <SelectItem key={a.id} value={a.id}>
                    {a.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>
          <FormField label="Forma de pagamento">
            <Select
              value={method}
              onValueChange={(v) => {
                setMethod(v as typeof method);
              }}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PAYMENT_OPTIONS.map((o) => (
                  <SelectItem key={o.value} value={o.value}>
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>
        </div>
        <label className="flex items-start gap-4">
          <span className="min-w-0 flex-1">
            <span className="block font-medium">Inverter os sinais (extrato de cartão)</span>
            <span className="text-muted block text-sm leading-relaxed">
              Extratos de cartão trazem as compras como valor positivo. Ligue para tratar positivo como saída e negativo
              como entrada. As categorias precisam combinar com o novo sentido.
            </span>
          </span>
          <Switch checked={invert} onCheckedChange={setInvert} className="mt-0.5" />
        </label>
        <p className="text-muted flex gap-2 text-xs leading-relaxed">
          <Info aria-hidden className="mt-px size-3.5 shrink-0" />
          <span>
            Linhas que já existem na conta (mesma data, valor e descrição) são puladas sozinhas. As linhas entram como
            pagas, na conta escolhida.
          </span>
        </p>
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium" aria-live="polite">
          {summary.selected} de {summary.total} linhas marcadas
        </p>
        <Button
          size="sm"
          variant="ghost"
          loading={setAll.isPending}
          needsConnection
          onClick={() => {
            setAll.mutate(!allSelected);
          }}
        >
          {allSelected ? 'Desmarcar todas' : 'Marcar todas'}
        </Button>
      </div>

      <Card className="overflow-hidden">
        <ul className="divide-border divide-y">
          {visible.map((row) => (
            <ReviewRow
              key={row.id}
              row={row}
              categories={categories}
              invert={invert}
              onChange={(change) => {
                patch(row.id, change);
              }}
            />
          ))}
        </ul>
        {shown < rows.length ? (
          <div className="border-border border-t p-3 text-center">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setShown((n) => n + PAGE_SIZE);
              }}
            >
              Mostrar mais ({rows.length - shown} restantes)
            </Button>
          </div>
        ) : null}
      </Card>

      <div className="bg-surface border-border rounded-card shadow-card sticky bottom-[calc(5rem+env(safe-area-inset-bottom))] z-10 grid gap-3 border p-4 sm:bottom-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1 basis-60">
            <p className="tabular text-sm font-medium">{reviewTotalsText(summary)}</p>
            <p role="status" className={cn('text-xs', blocker ? 'text-warning-text' : 'text-muted')}>
              {blocker ?? 'Tudo certo. Ao importar, as linhas marcadas viram lançamentos.'}
            </p>
          </div>
          <Button
            icon={<CircleCheck />}
            loading={confirm.isPending}
            disabled={blocker !== null}
            needsConnection
            onClick={() => void submit()}
          >
            Importar {summary.selected} {summary.selected === 1 ? 'lançamento' : 'lançamentos'}
          </Button>
        </div>
        <ErrorBox message={error} />
      </div>
    </div>
  );
}

function ReviewRow({
  row,
  categories,
  invert,
  onChange,
}: {
  row: ImportRow;
  categories: Category[];
  invert: boolean;
  onChange: (change: { categoryId?: string | null; description?: string; selected?: boolean }) => void;
}) {
  const options = categoriesForRow(categories, row, invert);
  const categoryId = validCategoryId(row, categories, invert);
  const amount = effectiveAmount(row, invert);
  const [description, setDescription] = useState(row.description);

  return (
    <li
      className={cn(
        'grid items-center gap-x-3 gap-y-2 p-3 sm:grid-cols-[auto_5.5rem_minmax(0,1fr)_8rem_13rem] sm:px-4',
        'grid-cols-[auto_minmax(0,1fr)_auto]',
        !row.selected && 'opacity-55',
      )}
    >
      <Checkbox
        checked={row.selected}
        aria-label={`Importar ${row.description}`}
        onCheckedChange={(checked) => {
          onChange({ selected: checked === true });
        }}
      />
      <span className="text-muted tabular text-xs sm:text-sm">{formatDate(row.date, 'dd/MM/yy')}</span>
      <Input
        aria-label={`Descrição de ${row.description}`}
        value={description}
        maxLength={120}
        className="h-9 min-w-0 max-sm:col-span-2 max-sm:col-start-2"
        onChange={(event) => {
          setDescription(event.target.value);
        }}
        onBlur={() => {
          const next = description.trim();
          if (next === '') setDescription(row.description);
          else if (next !== row.description) onChange({ description: next });
        }}
      />
      <span
        className={cn(
          'tabular text-right text-sm font-semibold max-sm:col-start-3 max-sm:row-start-1',
          amount < 0 ? 'text-danger-text' : 'text-success-text',
        )}
      >
        {amount < 0 ? '−' : '+'} {formatBRL(Math.abs(amount))}
      </span>
      <div className="max-sm:col-span-3">
        <Select
          value={categoryId ?? ''}
          onValueChange={(value) => {
            onChange({ categoryId: value });
          }}
        >
          <SelectTrigger className="h-9" aria-label={`Categoria de ${row.description}`}>
            <SelectValue placeholder={row.selected ? 'Escolha a categoria' : 'Sem categoria'} />
          </SelectTrigger>
          <SelectContent>
            {options.map((c) => (
              <SelectItem key={c.id} value={c.id}>
                {c.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </li>
  );
}
