import { useMemo, useState } from 'react';

import { ENGINE_BILL_DAYS, ENGINE_FLOW_MONTHS, ENGINE_PROJECTION_MONTHS } from '@/components/mascot/MascotEngine';
import { Chip, cn, PageHeader, Skeleton } from '@/components/ui';
import { LoadError } from '@/features/cards/card-bits';
import { monthLabel } from '@/lib/dates';
import { healthScore } from '@/lib/score';
import {
  useCardUsage,
  useCashFlow,
  useCategorySpending,
  useGoalsProgress,
  useInvestments,
  useMonthSummary,
  useProjection,
  useUpcomingBills,
  useWallet,
} from '@/services/queries';
import { useMascot } from '@/stores/mascot';
import { usePeriod } from '@/stores/period';

import { Loadable, SectionCard } from './bits';
import { CashFlowChart, CategoryDonut, MiniProjection } from './Charts';
import { activeCategory, donutSlices, filterBills, flowRows, priorityGoals, scoreInputFrom } from './dashboard-view';
import { Kpis } from './Kpis';
import { CardsUsageList, MascotCard, PriorityGoalsList, UpcomingBillsList } from './Lists';
import { WalletPanel } from './WalletPanel';

const lines = (n: number) =>
  Array.from({ length: n }, (_, i) => <Skeleton key={i} className={cn('h-10', i % 2 ? 'w-4/5' : 'w-full')} />);

/** / — Dashboard (§4.1). Tudo responde ao mês do seletor global; a rosca filtra a tela por categoria. */
export function DashboardPage() {
  const month = usePeriod((s) => s.month);
  const { enabled: mascotEnabled } = useMascot();
  const [categoryId, setCategoryId] = useState<string | null>(null);

  const overview = useMonthSummary(month);
  const wallet = useWallet();
  const cashFlow = useCashFlow(month, ENGINE_FLOW_MONTHS);
  const categories = useCategorySpending(month, ENGINE_FLOW_MONTHS);
  const bills = useUpcomingBills(ENGINE_BILL_DAYS);
  const projection = useProjection(ENGINE_PROJECTION_MONTHS);
  const cards = useCardUsage();
  const goals = useGoalsProgress();
  const investments = useInvestments();

  const filtered = activeCategory(categories.data, categoryId);
  // A categoria sumiu do novo período: limpa a seleção (senão ela volta sozinha ao trocar de mês de novo)
  if (categories.data && categoryId !== null && !filtered) setCategoryId(null);

  const score = useMemo(() => {
    if (!overview.data || !cards.data || !cashFlow.data || !investments.data || !goals.data || !bills.data) {
      return null;
    }
    return healthScore(
      scoreInputFrom({
        overview: overview.data,
        cards: cards.data,
        cashFlow: cashFlow.data,
        investments: investments.data,
        goals: goals.data,
        bills: bills.data,
      }),
    );
  }, [overview.data, cards.data, cashFlow.data, investments.data, goals.data, bills.data]);

  const header = (
    <PageHeader
      title="Dashboard"
      description={
        <>
          Como está <span className="text-primary font-medium">{monthLabel(month)}</span>: carteira, contas, metas e o
          que vem pela frente.
        </>
      }
    />
  );

  if (overview.isError) {
    return (
      <div className="flex flex-col gap-8">
        {header}
        <LoadError what="o resumo do mês" onRetry={() => void overview.refetch()} />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {header}

      {filtered ? (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted">Filtrando a tela por</span>
          <Chip
            dotColor={filtered.color}
            onRemove={() => {
              setCategoryId(null);
            }}
            removeLabel={`Limpar o filtro ${filtered.name}`}
          >
            {filtered.name}
          </Chip>
        </div>
      ) : null}

      {/* No celular a ordem prioriza Carteira × Despesas e depois os vencimentos; do md em diante vale a ordem do código */}
      <div className="grid gap-4 md:grid-cols-2 lg:gap-6 xl:grid-cols-3">
        <div className="order-1 md:col-span-full md:order-none">
          {overview.data ? (
            <WalletPanel overview={overview.data} wallet={wallet.data} />
          ) : (
            <div aria-busy className="rounded-card border-border bg-surface flex flex-col gap-4 border p-6">
              <span className="sr-only">Carregando a carteira e as despesas…</span>
              <Skeleton className="h-5 w-56" />
              <div className="grid gap-6 sm:grid-cols-3">{lines(3)}</div>
              <Skeleton className="h-6 w-full" />
            </div>
          )}
        </div>

        <div className="order-3 md:col-span-full md:order-none">
          {overview.data && investments.data ? (
            <Kpis
              score={score}
              values={{
                balance: overview.data.balance,
                income: overview.data.income,
                expenses: filtered ? (filtered.totals.at(-1) ?? 0) : overview.data.expenses.total,
                expensesCategory: filtered?.name ?? null,
                invested: overview.data.netWorth.investments,
                investedApplied: investments.data.reduce((s, i) => s + i.investedAmount, 0),
              }}
            />
          ) : (
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
              {Array.from({ length: 5 }, (_, i) => (
                <Skeleton key={i} className="rounded-card h-24" />
              ))}
            </div>
          )}
        </div>

        <SectionCard
          title="Receitas × despesas"
          description="Últimos 6 meses"
          className="order-5 md:col-span-full md:order-none xl:col-span-2"
        >
          <Loadable query={cashFlow} what="o fluxo dos meses" skeleton={<Skeleton className="h-64 w-full" />}>
            {(points) => <CashFlowChart rows={flowRows(points, filtered)} categoryName={filtered?.name ?? null} />}
          </Loadable>
        </SectionCard>

        <SectionCard
          title="Gastos por categoria"
          description="Toque numa categoria para filtrar"
          className="order-6 md:order-none"
        >
          <Loadable
            query={categories}
            what="os gastos por categoria"
            skeleton={<Skeleton className="mx-auto aspect-square w-full max-w-56 rounded-full" />}
          >
            {(report) => {
              const slices = donutSlices(report);
              return slices.length === 0 ? (
                <p className="text-muted text-sm">Sem despesas em {monthLabel(month)} ainda.</p>
              ) : (
                <CategoryDonut slices={slices} selected={filtered?.categoryId ?? null} onSelect={setCategoryId} />
              );
            }}
          </Loadable>
        </SectionCard>

        <SectionCard
          title="Próximos vencimentos"
          description="Atrasados e os próximos 15 dias"
          className="order-2 md:order-none"
        >
          <Loadable query={bills} what="os vencimentos" skeleton={lines(4)}>
            {(list) => (
              <UpcomingBillsList bills={filterBills(list, filtered?.categoryId ?? null)} filtered={filtered !== null} />
            )}
          </Loadable>
        </SectionCard>

        <SectionCard
          title="Uso dos cartões"
          description="Limite disponível de cada cartão"
          className="order-7 md:order-none"
        >
          <Loadable query={cards} what="os cartões" skeleton={lines(3)}>
            {(usage) => <CardsUsageList usage={usage} />}
          </Loadable>
        </SectionCard>

        <SectionCard
          title="Projeção"
          description="Saldo previsto nos próximos 6 meses"
          className="order-8 md:order-none"
        >
          <Loadable query={projection} what="a projeção" skeleton={<Skeleton className="h-36 w-full" />}>
            {(result) => <MiniProjection projection={result} />}
          </Loadable>
        </SectionCard>

        <SectionCard
          title="Metas prioritárias"
          className={cn('order-9 md:col-span-full md:order-none', mascotEnabled && 'xl:col-span-2')}
        >
          <Loadable query={goals} what="as metas" skeleton={lines(3)}>
            {(list) => <PriorityGoalsList goals={priorityGoals(list)} />}
          </Loadable>
        </SectionCard>

        {mascotEnabled ? (
          <SectionCard
            title="Fox"
            description="Como as coisas estão agora"
            className="order-4 md:col-span-full md:order-none xl:col-span-1"
          >
            <MascotCard />
          </SectionCard>
        ) : null}
      </div>
    </div>
  );
}
