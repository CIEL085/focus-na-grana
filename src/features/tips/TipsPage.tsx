import { Calculator, ChevronRight, Info, Library, ListChecks } from 'lucide-react';
import { useMemo, useState } from 'react';

import { FOX_POSES } from '@/components/mascot/fox-poses';
import { PageHeader, Skeleton, Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui';
import { SectionCard } from '@/features/dashboard/bits';
import { useCardUsage, useCashFlow, useGoalsProgress, useInvestments, useTips } from '@/services/queries';
import { usePeriod } from '@/stores/period';
import type { Tip } from '@/types/entities';

import { Calculators } from './Calculators';
import { Checklists } from './Checklists';
import { FoxAiTips } from './FoxAiTips';
import { TipDetailDialog, TipLibrary } from './TipLibrary';
import { EDUCATIONAL_NOTICE, TILE_CLASS, tipsForYou, userStatusFrom } from './tips-view';

/** Mesmos 6 meses do motor do Fox e da tela de Investimentos: a consulta sai do mesmo cache. */
const FLOW_MONTHS = 6;

/** /dicas (§4.8): dicas para você, biblioteca educativa, checklists e mini-calculadoras. */
export function TipsPage() {
  const tips = useTips();
  const [detail, setDetail] = useState<{ tip: Tip | null; open: boolean }>({ tip: null, open: false });
  const openTip = (tip: Tip) => {
    setDetail({ tip, open: true });
  };

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Dicas"
        description="Conceitos, checklists e calculadoras para decidir com mais calma, no seu ritmo."
      />
      <FoxAiTips />
      {/* Com a consulta em erro a seção some (a biblioteca abaixo já mostra o erro), em vez de carregar para sempre */}
      <ForYou tips={tips.isError ? [] : tips.data} onOpen={openTip} />
      <Tabs defaultValue="biblioteca" className="flex flex-col gap-5">
        {/* No celular só o texto: com os ícones as três abas não cabem e 'Calculadoras' fica cortada */}
        <TabsList aria-label="Seções de dicas" className="overflow-y-hidden max-sm:[&_svg]:hidden">
          <TabsTrigger value="biblioteca">
            <Library aria-hidden /> Biblioteca
          </TabsTrigger>
          <TabsTrigger value="checklists">
            <ListChecks aria-hidden /> Checklists
          </TabsTrigger>
          <TabsTrigger value="calculadoras">
            <Calculator aria-hidden /> Calculadoras
          </TabsTrigger>
        </TabsList>
        <TabsContent value="biblioteca">
          <TipLibrary query={tips} onOpen={openTip} />
        </TabsContent>
        <TabsContent value="checklists">
          <Checklists />
        </TabsContent>
        <TabsContent value="calculadoras">
          <Calculators />
        </TabsContent>
      </Tabs>
      <p className="text-muted flex items-start gap-2 text-xs">
        <Info aria-hidden className="mt-px size-3.5 shrink-0" />
        {EDUCATIONAL_NOTICE} Nenhum produto, ativo ou instituição é indicado aqui.
      </p>
      <TipDetailDialog
        tip={detail.tip}
        open={detail.open}
        all={tips.data ?? []}
        onOpen={openTip}
        onOpenChange={(open) => {
          setDetail((d) => ({ ...d, open }));
        }}
      />
    </div>
  );
}

function ForYou({ tips, onOpen }: { tips: Tip[] | undefined; onOpen: (tip: Tip) => void }) {
  const month = usePeriod((s) => s.month);
  const cashFlow = useCashFlow(month, FLOW_MONTHS);
  const investments = useInvestments();
  const cards = useCardUsage();
  const goals = useGoalsProgress();
  const queries = [cashFlow, investments, cards, goals];

  const picks = useMemo(() => {
    if (!tips || !cashFlow.data || !investments.data || !cards.data || !goals.data) return null;
    const status = userStatusFrom({
      cashFlow: cashFlow.data,
      investments: investments.data,
      cards: cards.data,
      goals: goals.data,
    });
    return tipsForYou(tips, status);
  }, [tips, cashFlow.data, investments.data, cards.data, goals.data]);

  // Sem os dados da situação, a seção some: as dicas gerais continuam na biblioteca logo abaixo
  if (queries.some((q) => q.isError) || tips?.length === 0) return null;

  return (
    <SectionCard title="Dicas para você" description="Escolhidas pelo Fox olhando a sua situação agora.">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
        <img src={FOX_POSES.thinking} alt="" className="w-16 shrink-0 self-center sm:w-24 lg:w-28" />
        {picks === null ? (
          <div aria-busy className="grid flex-1 gap-3 xl:grid-cols-3">
            <span className="sr-only">Escolhendo dicas para você…</span>
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="rounded-input h-28" />
            ))}
          </div>
        ) : (
          <ul className="grid min-w-0 flex-1 gap-3 xl:grid-cols-3">
            {picks.map(({ tip, reason }) => (
              <li key={tip.id} className="min-w-0">
                <button
                  type="button"
                  onClick={() => {
                    onOpen(tip);
                  }}
                  className={TILE_CLASS}
                >
                  <span className="text-muted text-xs leading-snug">{reason}</span>
                  <span className="text-primary font-display text-sm leading-snug font-semibold">{tip.title}</span>
                  <span className="text-brand-text mt-auto inline-flex items-center gap-1 pt-1 text-xs font-medium">
                    Ler dica <ChevronRight aria-hidden className="size-3.5" />
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </SectionCard>
  );
}
