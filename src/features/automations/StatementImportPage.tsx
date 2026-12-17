import { ArrowLeft, FileSpreadsheet, RotateCcw, Trash2, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';

import { FOX_POSES } from '@/components/mascot/fox-poses';
import {
  Badge,
  Button,
  Card,
  CardContent,
  EmptyState,
  PageHeader,
  Skeleton,
  SpiralLoader,
  toast,
} from '@/components/ui';
import { LoadError } from '@/features/cards/card-bits';
import { ErrorBox } from '@/features/customize/ErrorBox';
import { messageOf } from '@/features/customize/customize-view';
import { formatDate } from '@/lib/dates';
import { isApiMode } from '@/services/config';
import { assertStatementFile } from '@/services/automations-shared';
import { useImportJob, useImportJobs, useRemoveImport, useRetryImport, useStartImport } from '@/services/queries';
import { useMascot } from '@/stores/mascot';
import type { ImportJob } from '@/types/automations';

import { importStatusText } from './automations-view';
import { StatementReview } from './StatementReview';

/** /importar-extrato: envia o CSV/OFX do banco, acompanha a leitura e leva à revisão. Só com conta. */
export function StatementImportPage() {
  const [params, setParams] = useSearchParams();
  const selectedId = params.get('importacao') ?? undefined;
  const select = (id: string | undefined) => {
    setParams(id === undefined ? {} : { importacao: id });
  };

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        back={
          <Link to="/configuracoes" className="text-muted hover:text-primary inline-flex items-center gap-1 text-sm">
            <ArrowLeft aria-hidden className="size-4" /> Configurações
          </Link>
        }
        title="Importar extrato"
        description="Envie o CSV ou OFX do seu banco. Eu leio, você revisa as categorias e confirma: só depois disso os lançamentos entram."
      />
      {isApiMode ? (
        selectedId === undefined ? (
          <>
            <UploadCard onStarted={select} />
            <JobList onOpen={select} />
          </>
        ) : (
          <JobDetail
            id={selectedId}
            onBack={() => {
              select(undefined);
            }}
          />
        )
      ) : (
        <Card>
          <EmptyState
            illustration={<img src={FOX_POSES.sleeping} alt="" className="w-32" />}
            title="Disponível com conta"
            description="A importação de extrato roda no servidor e guarda o arquivo na sua conta. No modo demonstração ela fica desligada. Entre ou crie uma conta para usar."
          />
        </Card>
      )}
    </div>
  );
}

function UploadCard({ onStarted }: { onStarted: (id: string) => void }) {
  const start = useStartImport();
  const { reactTo } = useMascot();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);

  function choose(next: File | null) {
    setError(null);
    setFile(next);
    if (!next) return;
    try {
      assertStatementFile(next);
    } catch (e) {
      setError(messageOf(e));
    }
  }

  async function send() {
    if (!file) return;
    setError(null);
    try {
      const job = await start.mutateAsync({ file });
      setFile(null);
      if (input.current) input.current.value = '';
      reactTo('counting', 'Recebi o arquivo! Vou ler com calma, volto já.', 4000);
      onStarted(job.id);
    } catch (e) {
      setError(messageOf(e));
    }
  }

  return (
    <Card>
      <CardContent className="grid gap-4">
        <div>
          <h2 className="font-display text-base font-semibold">Enviar um extrato</h2>
          <p className="text-muted text-sm leading-relaxed">
            Aceito arquivos .csv, .ofx e .txt de até 5 MB. O arquivo fica guardado na sua conta, só você acessa, e dá
            para apagar depois. A leitura roda no servidor: pode levar até um minuto.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <input
            ref={input}
            id="arquivo-extrato"
            type="file"
            accept=".csv,.ofx,.txt,text/csv,text/plain"
            className="sr-only"
            onChange={(event) => {
              choose(event.target.files?.[0] ?? null);
            }}
          />
          <Button
            variant="secondary"
            icon={<FileSpreadsheet />}
            onClick={() => {
              input.current?.click();
            }}
          >
            {file ? 'Trocar arquivo' : 'Escolher arquivo'}
          </Button>
          <span className="text-muted min-w-0 flex-1 truncate text-sm" aria-live="polite">
            {file ? `${file.name} (${(file.size / 1024).toFixed(0)} KB)` : 'Nenhum arquivo escolhido.'}
          </span>
          <Button
            icon={<Upload />}
            loading={start.isPending}
            disabled={!file || error !== null}
            onClick={() => void send()}
          >
            Enviar para leitura
          </Button>
        </div>
        <ErrorBox message={error} />
        <p className="text-muted text-xs leading-relaxed">
          Extrato de cartão de crédito costuma trazer as compras como valor positivo: na revisão há uma chave para
          inverter os sinais.
        </p>
      </CardContent>
    </Card>
  );
}

function JobList({ onOpen }: { onOpen: (id: string) => void }) {
  const jobs = useImportJobs();
  const retry = useRetryImport();
  const remove = useRemoveImport();

  async function run(action: () => Promise<unknown>, done: string) {
    try {
      await action();
      toast({ tone: 'success', title: done });
    } catch (e) {
      toast({ tone: 'danger', title: 'Não deu certo', description: messageOf(e) });
    }
  }

  if (jobs.isPending) {
    return (
      <div aria-busy>
        <span className="sr-only">Carregando suas importações…</span>
        <Skeleton className="rounded-card h-24" />
      </div>
    );
  }
  if (jobs.isError) return <LoadError what="as importações" onRetry={() => void jobs.refetch()} />;
  if (jobs.data.length === 0) {
    return <p className="text-muted text-sm">Nenhuma importação ainda. Envie o primeiro extrato acima.</p>;
  }
  return (
    <section aria-labelledby="importacoes" className="grid gap-3">
      <h2 id="importacoes" className="font-display text-base font-semibold">
        Suas importações
      </h2>
      <ul className="grid gap-2">
        {jobs.data.map((job) => (
          <li key={job.id}>
            <Card className="flex flex-wrap items-center gap-3 p-4">
              <JobTitle job={job} />
              <div className="flex flex-wrap items-center gap-2">
                {job.status === 'ready' ||
                job.status === 'confirmed' ||
                job.status === 'pending' ||
                job.status === 'processing' ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      onOpen(job.id);
                    }}
                  >
                    {job.status === 'ready' ? 'Revisar' : 'Abrir'}
                  </Button>
                ) : null}
                {job.status === 'error' ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    icon={<RotateCcw />}
                    loading={retry.isPending && retry.variables === job.id}
                    onClick={() => void run(() => retry.mutateAsync(job.id), 'Vou tentar ler de novo')}
                  >
                    Tentar de novo
                  </Button>
                ) : null}
                <Button
                  size="sm"
                  variant="ghost"
                  icon={<Trash2 />}
                  aria-label={`Apagar a importação ${job.originalName ?? ''}`}
                  loading={remove.isPending && remove.variables === job.id}
                  onClick={() => void run(() => remove.mutateAsync(job.id), 'Importação apagada')}
                >
                  Apagar
                </Button>
              </div>
            </Card>
          </li>
        ))}
      </ul>
    </section>
  );
}

function JobTitle({ job }: { job: ImportJob }) {
  const status = importStatusText(job);
  return (
    <div className="min-w-0 flex-1 basis-56">
      <p className="truncate font-medium">{job.originalName ?? `Extrato ${job.kind.toUpperCase()}`}</p>
      <p className="text-muted flex flex-wrap items-center gap-2 text-xs">
        <span>{formatDate(job.createdAt.slice(0, 10))}</span>
        <Badge tone={status.tone}>{status.label}</Badge>
        {job.status === 'ready' || job.status === 'confirmed' ? <span>{job.rowsCount} linhas</span> : null}
      </p>
      {job.status === 'error' && job.errorMessage ? (
        <p className="text-danger-text mt-1 text-xs">{job.errorMessage}</p>
      ) : null}
    </div>
  );
}

function JobDetail({ id, onBack }: { id: string; onBack: () => void }) {
  const job = useImportJob(id);
  const retry = useRetryImport();
  const [error, setError] = useState<string | null>(null);

  const back = (
    <Button variant="ghost" size="sm" icon={<ArrowLeft />} onClick={onBack} className="self-start">
      Todas as importações
    </Button>
  );

  if (job.isPending) return <Skeleton className="rounded-card h-40" aria-busy />;
  if (job.isError) {
    return (
      <div className="grid gap-3">
        {back}
        <LoadError what="esta importação" onRetry={() => void job.refetch()} />
      </div>
    );
  }
  const data = job.data;

  if (data.status === 'pending' || data.status === 'processing') {
    return (
      <div className="grid gap-4">
        {back}
        <Card>
          <div role="status" aria-live="polite" className="flex flex-col items-center gap-3 px-6 py-10 text-center">
            <SpiralLoader size="lg" label={null} />
            <h2 className="font-display text-lg font-semibold">
              {data.status === 'pending' ? 'Na fila para ler' : 'Lendo o seu extrato…'}
            </h2>
            <p className="text-muted max-w-[46ch] text-sm leading-relaxed">
              {data.originalName ? `${data.originalName}. ` : ''}A leitura roda no servidor e costuma levar menos de um
              minuto. Pode sair desta tela: o resultado fica salvo e aparece em “Suas importações”.
            </p>
          </div>
        </Card>
      </div>
    );
  }

  if (data.status === 'error') {
    return (
      <div className="grid gap-4">
        {back}
        <Card>
          <EmptyState
            illustration={<img src={FOX_POSES.worried} alt="" className="w-28" />}
            title="Não consegui ler este arquivo"
            description={
              data.errorMessage ?? 'Algo deu errado na leitura. Confira se é o extrato do banco em CSV ou OFX.'
            }
            action={
              <>
                <Button
                  icon={<RotateCcw />}
                  loading={retry.isPending}
                  onClick={() => {
                    setError(null);
                    retry.mutateAsync(id).catch((e: unknown) => {
                      setError(messageOf(e));
                    });
                  }}
                >
                  Tentar de novo
                </Button>
                <Button variant="secondary" onClick={onBack}>
                  Enviar outro arquivo
                </Button>
              </>
            }
          />
          <div className="px-6 pb-6">
            <ErrorBox message={error} />
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="grid gap-4">
      {back}
      <StatementReview job={data} />
    </div>
  );
}
