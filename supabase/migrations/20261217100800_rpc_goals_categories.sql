-- RPCs de metas (criar, editar, aporte, pausar/retomar/arquivar, ordenar, duplicar) e de categorias (ordenar).
-- Os cálculos "bonitos" (ritmo, marcos, status adiantada/atrasada) continuam em src/lib/goals.ts; aqui só o que
-- precisa ser atômico: valor atual/alvo para decidir "concluída", vínculos e prioridades.

-- ---------------------------------------------------------------- valor atual e alvo (src/lib/goals.ts)

create function private.goal_current(p_goal public.goals) returns bigint
language sql
stable
set search_path = ''
as $$
  select case p_goal.funding_mode
    when 'linkedInvestments' then
      coalesce((
        select sum(i.current_amount)
        from public.goal_investments gi join public.investments i on i.id = gi.investment_id
        where gi.goal_id = p_goal.id
      ), 0)
    when 'linkedDebt' then
      coalesce((select d.installments_paid::bigint * d.installment_amount from public.debts d where d.id = p_goal.linked_debt_id), 0)
    else
      p_goal.initial_amount + coalesce((select sum(c.amount) from public.goal_contributions c where c.goal_id = p_goal.id), 0)
  end
$$;

create function private.goal_target(p_goal public.goals) returns bigint
language sql
stable
set search_path = ''
as $$
  select case
    when p_goal.funding_mode = 'linkedDebt' then
      coalesce(
        (select d.installments_total::bigint * d.installment_amount from public.debts d where d.id = p_goal.linked_debt_id),
        p_goal.target_amount
      )
    else p_goal.target_amount
  end
$$;

-- Status que o app mostra: ativa/concluída seguem o progresso; pausada e arquivada são decisão da pessoa.
create function private.goal_effective_status(p_goal public.goals) returns text
language sql
stable
set search_path = ''
as $$
  select case
    when p_goal.status not in ('active', 'done') then p_goal.status
    when private.goal_current(p_goal) >= private.goal_target(p_goal) then 'done'
    else 'active'
  end
$$;

-- Meta (colunas da tabela) + `linked_investment_ids` + `effective_status` (a coluna `status` é a gravada).
create function private.goal_json(p_id uuid) returns jsonb
language sql
stable
set search_path = ''
as $$
  select to_jsonb(g) || jsonb_build_object(
    'linked_investment_ids',
    coalesce((select jsonb_agg(gi.investment_id order by gi.created_at, gi.investment_id)
              from public.goal_investments gi where gi.goal_id = g.id), '[]'::jsonb),
    'effective_status', private.goal_effective_status(g)
  )
  from public.goals g
  where g.id = p_id
$$;

-- ---------------------------------------------------------------- validação e limpeza por modo

-- Regras que cruzam campos (checkGoalRules), limpeza dos campos que não valem no modo escolhido (cleanForMode) e
-- conferência dos vínculos (assertLinks). Devolve os valores já limpos.
create function private.clean_goal(
  p_mode text, p_target bigint, p_monthly bigint, p_inv uuid[], p_debt uuid, p_deadline date, p_start date,
  out o_target bigint, out o_monthly bigint, out o_inv uuid[], out o_debt uuid
) returns record
language plpgsql
set search_path = ''
as $$
declare
  v_inv uuid;
  v_debt public.debts;
begin
  if p_mode <> 'linkedDebt' and p_target <= 0 then
    perform private.fail_validation('targetAmount', 'O valor-alvo deve ser maior que zero.');
  end if;
  if p_mode = 'monthly' and p_monthly is null then
    perform private.fail_validation('monthlyContribution', 'Informe o aporte mensal.');
  end if;
  if p_mode = 'linkedInvestments' and cardinality(coalesce(p_inv, '{}')) = 0 then
    perform private.fail_validation('linkedInvestmentIds', 'Vincule ao menos um investimento.');
  end if;
  if p_mode = 'linkedDebt' and p_debt is null then
    perform private.fail_validation('linkedDebtId', 'Escolha a dívida.');
  end if;

  o_target := p_target;
  o_monthly := case when p_mode = 'monthly' then p_monthly end;
  o_inv := case when p_mode = 'linkedInvestments' then p_inv else '{}' end;
  o_debt := case when p_mode = 'linkedDebt' then p_debt end;

  foreach v_inv in array o_inv loop
    if not exists (select 1 from public.investments i where i.id = v_inv) then
      perform private.fail_validation('linkedInvestmentIds', 'Investimento não encontrado.');
    end if;
  end loop;
  if o_debt is not null then
    select * into v_debt from public.debts d where d.id = o_debt;
    if not found then
      perform private.fail_validation('linkedDebtId', 'Dívida não encontrada.');
    end if;
    if v_debt.type = 'recurring' or v_debt.installments_total < 1 then
      perform private.fail_validation('linkedDebtId', 'Escolha uma dívida com número de parcelas definido.');
    end if;
    o_target := v_debt.installments_total::bigint * v_debt.installment_amount;
  end if;
  if p_deadline < p_start then
    perform private.fail_validation('deadline', 'O prazo não pode ser antes da criação da meta.');
  end if;
end;
$$;

create function private.normalize_milestones(p_value int[]) returns int[]
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p_value is null or cardinality(p_value) = 0 then
    return '{25,50,75,100}';
  end if;
  if exists (select 1 from unnest(p_value) m where m not between 1 and 100) then
    perform private.fail_validation('milestones', 'Cada marco deve ficar entre 1% e 100%.');
  end if;
  return array(select distinct m from unnest(p_value) m order by m);
end;
$$;

create function private.json_ints(p_item jsonb, p_key text, p_field text) returns int[]
language plpgsql
immutable
set search_path = ''
as $$
declare
  v jsonb := p_item -> p_key;
begin
  if v is null or jsonb_typeof(v) = 'null' then
    return null;
  end if;
  if jsonb_typeof(v) <> 'array' then
    perform private.fail_validation(p_field, 'Envie uma lista de números.');
  end if;
  return array(select e::int from jsonb_array_elements_text(v) e);
end;
$$;

-- Validações de texto/enum da meta, comuns a criar e editar.
create function private.assert_goal_fields(
  p_name text, p_kind text, p_icon text, p_color text, p_description text, p_cover text, p_mode text, p_status text
) returns void
language plpgsql
set search_path = ''
as $$
begin
  if char_length(p_name) = 0 then
    perform private.fail_validation('name', 'Informe o nome da meta.');
  end if;
  if char_length(p_name) > 60 then
    perform private.fail_validation('name', 'Máximo de 60 caracteres.');
  end if;
  if p_kind not in ('reserve', 'trip', 'purchase', 'payoff', 'investment', 'custom') then
    perform private.fail_validation('kind', 'Tipo de meta inválido.');
  end if;
  if char_length(p_icon) = 0 then
    perform private.fail_validation('icon', 'Escolha um ícone.');
  end if;
  if p_color !~ '^#[0-9a-fA-F]{6}$' then
    perform private.fail_validation('color', 'Cor inválida (use #RRGGBB).');
  end if;
  if char_length(coalesce(p_description, '')) > 300 then
    perform private.fail_validation('description', 'Máximo de 300 caracteres.');
  end if;
  if char_length(coalesce(p_cover, '')) > 300 then
    perform private.fail_validation('cover', 'Máximo de 300 caracteres.');
  end if;
  if p_mode not in ('manual', 'monthly', 'linkedInvestments', 'linkedDebt') then
    perform private.fail_validation('fundingMode', 'Forma de alimentação inválida.');
  end if;
  if p_status not in ('active', 'paused', 'done', 'archived') then
    perform private.fail_validation('status', 'Status inválido.');
  end if;
end;
$$;

-- ---------------------------------------------------------------- criar

-- p_goal (snake_case): name, target_amount, initial_amount, deadline, start_date (padrão hoje), kind, icon, color,
-- cover, description, funding_mode, monthly_contribution, linked_investment_ids, linked_debt_id, milestones,
-- priority (padrão: última), status (padrão active). Meta vinculada nasce com o progresso do vínculo como ponto
-- de partida (`initial_amount`), para não aparecer "adiantada" sem um real novo.
create function public.create_goal(p_goal jsonb) returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_name text := btrim(coalesce(p_goal ->> 'name', ''));
  v_mode text := p_goal ->> 'funding_mode';
  v_status text := coalesce(p_goal ->> 'status', 'active');
  v_target bigint := case when p_goal ->> 'target_amount' is not null then private.json_cents(p_goal, 'target_amount', 'targetAmount') else 0 end;
  v_initial bigint := case when p_goal ->> 'initial_amount' is not null then private.json_cents(p_goal, 'initial_amount', 'initialAmount') else 0 end;
  v_monthly bigint := case when p_goal ->> 'monthly_contribution' is not null then private.json_cents(p_goal, 'monthly_contribution', 'monthlyContribution') else null end;
  v_deadline date := private.json_date(p_goal, 'deadline', 'deadline');
  v_start date := coalesce(private.json_date(p_goal, 'start_date', 'createdAt'), private.user_today());
  v_inv uuid[] := private.json_uuids(p_goal, 'linked_investment_ids', 'linkedInvestmentIds');
  v_debt uuid := private.json_uuid(p_goal, 'linked_debt_id', 'linkedDebtId');
  v_priority int := (p_goal ->> 'priority')::int;
  v_clean record;
  v_row public.goals;
begin
  if v_deadline is null then
    perform private.fail_validation('deadline', 'Data inválida (use AAAA-MM-DD).');
  end if;
  if v_initial < 0 then
    perform private.fail_validation('initialAmount', 'O valor não pode ser negativo.');
  end if;
  if v_priority is not null and v_priority < 1 then
    perform private.fail_validation('priority', 'A prioridade começa em 1.');
  end if;
  perform private.assert_goal_fields(
    v_name, p_goal ->> 'kind', coalesce(p_goal ->> 'icon', ''), coalesce(p_goal ->> 'color', ''),
    p_goal ->> 'description', p_goal ->> 'cover', v_mode, v_status
  );
  select * into v_clean from private.clean_goal(v_mode, v_target, v_monthly, v_inv, v_debt, v_deadline, v_start);

  insert into public.goals (
    name, target_amount, initial_amount, deadline, start_date, kind, icon, color, cover, description, funding_mode,
    monthly_contribution, linked_debt_id, milestones, priority, status
  ) values (
    v_name, v_clean.o_target, v_initial, v_deadline, v_start, p_goal ->> 'kind', p_goal ->> 'icon', p_goal ->> 'color',
    nullif(p_goal ->> 'cover', ''), coalesce(p_goal ->> 'description', ''), v_mode, v_clean.o_monthly, v_clean.o_debt,
    private.normalize_milestones(private.json_ints(p_goal, 'milestones', 'milestones')), v_priority, v_status
  ) returning * into v_row;

  insert into public.goal_investments (goal_id, investment_id)
  select v_row.id, i from unnest(v_clean.o_inv) i;

  if v_mode in ('linkedInvestments', 'linkedDebt') then
    update public.goals g set initial_amount = private.goal_current(g) where g.id = v_row.id;
  end if;
  return private.goal_json(v_row.id);
end;
$$;

-- ---------------------------------------------------------------- editar

-- p_patch: as mesmas chaves de create_goal, só as que mudam (`cover: null` apaga a capa).
create function public.update_goal(p_id uuid, p_patch jsonb) returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  cur public.goals;
  nxt public.goals;
  v_old_inv uuid[];
  v_name text;
  v_mode text;
  v_status text;
  v_target bigint;
  v_initial bigint;
  v_monthly bigint;
  v_deadline date;
  v_start date;
  v_inv uuid[];
  v_debt uuid;
  v_clean record;
  v_link_changed boolean;
begin
  if p_patch is null or jsonb_typeof(p_patch) <> 'object' then
    perform private.fail_validation('patch', 'Envie os campos a alterar.');
  end if;
  select * into cur from public.goals where id = p_id for update;
  if not found then
    perform private.fail_not_found('Meta');
  end if;
  v_old_inv := array(select gi.investment_id from public.goal_investments gi where gi.goal_id = p_id order by gi.investment_id);

  v_name := btrim(coalesce(p_patch ->> 'name', cur.name));
  v_mode := coalesce(p_patch ->> 'funding_mode', cur.funding_mode);
  v_status := coalesce(p_patch ->> 'status', cur.status);
  v_target := case when p_patch ->> 'target_amount' is not null then private.json_cents(p_patch, 'target_amount', 'targetAmount') else cur.target_amount end;
  v_initial := case when p_patch ->> 'initial_amount' is not null then private.json_cents(p_patch, 'initial_amount', 'initialAmount') else cur.initial_amount end;
  v_monthly := case when p_patch ->> 'monthly_contribution' is not null then private.json_cents(p_patch, 'monthly_contribution', 'monthlyContribution') else cur.monthly_contribution end;
  v_deadline := coalesce(private.json_date(p_patch, 'deadline', 'deadline'), cur.deadline);
  v_start := coalesce(private.json_date(p_patch, 'start_date', 'createdAt'), cur.start_date);
  v_inv := case when p_patch ? 'linked_investment_ids' then private.json_uuids(p_patch, 'linked_investment_ids', 'linkedInvestmentIds') else v_old_inv end;
  v_debt := coalesce(private.json_uuid(p_patch, 'linked_debt_id', 'linkedDebtId'), cur.linked_debt_id);
  if v_initial < 0 then
    perform private.fail_validation('initialAmount', 'O valor não pode ser negativo.');
  end if;
  perform private.assert_goal_fields(
    v_name,
    coalesce(p_patch ->> 'kind', cur.kind), coalesce(p_patch ->> 'icon', cur.icon), coalesce(p_patch ->> 'color', cur.color),
    case when p_patch ? 'description' then p_patch ->> 'description' else cur.description end,
    case when p_patch ? 'cover' then p_patch ->> 'cover' else cur.cover end,
    v_mode, v_status
  );
  -- Valida com o que veio, antes de limpar: vínculo que sobrou de outro modo não trava a edição.
  select * into v_clean from private.clean_goal(v_mode, v_target, v_monthly, v_inv, v_debt, v_deadline, v_start);

  update public.goals
     set name = v_name, target_amount = v_clean.o_target, initial_amount = v_initial, deadline = v_deadline,
         start_date = v_start, kind = coalesce(p_patch ->> 'kind', kind), icon = coalesce(p_patch ->> 'icon', icon),
         color = coalesce(p_patch ->> 'color', color),
         cover = case when p_patch ? 'cover' then nullif(p_patch ->> 'cover', '') else cover end,
         description = case when p_patch ? 'description' then coalesce(p_patch ->> 'description', '') else description end,
         funding_mode = v_mode, monthly_contribution = v_clean.o_monthly, linked_debt_id = v_clean.o_debt,
         milestones = case when p_patch ? 'milestones'
           then private.normalize_milestones(private.json_ints(p_patch, 'milestones', 'milestones')) else milestones end,
         priority = coalesce((p_patch ->> 'priority')::int, priority),
         status = v_status
   where id = p_id;

  delete from public.goal_investments gi
   where gi.goal_id = p_id and not (gi.investment_id = any (v_clean.o_inv));
  insert into public.goal_investments (goal_id, investment_id)
  select p_id, i from unnest(v_clean.o_inv) i
  on conflict do nothing;

  -- Passou a ser vinculada ou trocou o vínculo: o ponto de partida do status precisa ser refeito.
  v_link_changed := v_mode in ('linkedInvestments', 'linkedDebt') and (
    cur.funding_mode <> v_mode
    or v_old_inv is distinct from array(select i from unnest(v_clean.o_inv) i order by i)
    or cur.linked_debt_id is distinct from v_clean.o_debt
  );
  select * into nxt from public.goals where id = p_id;
  if v_link_changed then
    update public.goals g set initial_amount = private.goal_current(nxt) where g.id = p_id;
    select * into nxt from public.goals where id = p_id;
  end if;
  -- Se o alvo subiu depois de concluída, ela volta a ficar ativa.
  if nxt.status = 'done' and private.goal_current(nxt) < private.goal_target(nxt) then
    update public.goals set status = 'active' where id = p_id;
  end if;
  return private.goal_json(p_id);
end;
$$;

-- ---------------------------------------------------------------- aporte

-- Só metas `manual` e `monthly` ativas recebem aportes. Devolve:
-- { contribution, goal, before_current, after_current, target, completed }
-- (o front calcula os marcos novos com newlyReachedMilestones e o progresso com src/lib/goals.ts).
create function public.add_goal_contribution(
  p_goal_id uuid,
  p_amount bigint,
  p_date date default null,
  p_note text default null
) returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_goal public.goals;
  v_date date := coalesce(p_date, private.user_today());
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_before bigint;
  v_after bigint;
  v_target bigint;
  v_completed boolean;
  v_row public.goal_contributions;
begin
  if p_amount is null or p_amount <= 0 then
    perform private.fail_validation('amount', 'O valor deve ser maior que zero.');
  end if;
  if char_length(coalesce(v_note, '')) > 200 then
    perform private.fail_validation('note', 'Máximo de 200 caracteres.');
  end if;
  select * into v_goal from public.goals where id = p_goal_id for update;
  if not found then
    perform private.fail_not_found('Meta');
  end if;
  if v_goal.funding_mode not in ('manual', 'monthly') then
    perform private.fail_conflict(
      'Esta meta é alimentada pelos investimentos ou pela dívida vinculada, não por aportes.'
    );
  end if;
  if private.goal_effective_status(v_goal) <> 'active' then
    perform private.fail_conflict('Só metas ativas recebem aportes.');
  end if;
  if v_date > private.user_today() then
    perform private.fail_validation('date', 'A data do aporte não pode ser futura: registre quando ele acontecer.');
  end if;

  v_before := private.goal_current(v_goal);
  v_target := private.goal_target(v_goal);
  insert into public.goal_contributions (goal_id, amount, date, note)
  values (p_goal_id, p_amount, v_date, v_note)
  returning * into v_row;
  v_after := private.goal_current(v_goal);
  v_completed := v_before < v_target and v_after >= v_target;
  if v_completed then
    update public.goals set status = 'done' where id = p_goal_id;
  end if;
  return jsonb_build_object(
    'contribution', to_jsonb(v_row),
    'goal', private.goal_json(p_goal_id),
    'before_current', v_before,
    'after_current', v_after,
    'target', v_target,
    'completed', v_completed
  );
end;
$$;

-- ---------------------------------------------------------------- pausar, retomar, arquivar

create function private.set_goal_status(p_id uuid, p_allowed text[], p_new text, p_message text) returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_goal public.goals;
begin
  select * into v_goal from public.goals where id = p_id for update;
  if not found then
    perform private.fail_not_found('Meta');
  end if;
  if private.goal_effective_status(v_goal) <> all (p_allowed) then
    perform private.fail_conflict(p_message);
  end if;
  update public.goals set status = p_new where id = p_id;
  return private.goal_json(p_id);
end;
$$;

create function public.pause_goal(p_id uuid) returns jsonb
language sql
set search_path = ''
as $$ select private.set_goal_status(p_id, array['active'], 'paused', 'Só metas ativas podem ser pausadas.') $$;

create function public.archive_goal(p_id uuid) returns jsonb
language sql
set search_path = ''
as $$
  select private.set_goal_status(p_id, array['active', 'paused', 'done'], 'archived', 'Esta meta já está arquivada.')
$$;

-- Reativa uma meta pausada ou arquivada (confere de novo os vínculos, que podem ter sumido enquanto parada).
create function public.resume_goal(p_id uuid) returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_goal public.goals;
  v_inv uuid[];
begin
  select * into v_goal from public.goals where id = p_id for update;
  if not found then
    perform private.fail_not_found('Meta');
  end if;
  if v_goal.status not in ('paused', 'archived') then
    perform private.fail_conflict('Esta meta já está ativa.');
  end if;
  v_inv := array(select gi.investment_id from public.goal_investments gi where gi.goal_id = p_id);
  perform private.clean_goal(
    v_goal.funding_mode, v_goal.target_amount, v_goal.monthly_contribution, v_inv, v_goal.linked_debt_id,
    v_goal.deadline, v_goal.start_date
  );
  -- Ao voltar de arquivada, a prioridade antiga pode já ter dono: vai para o fim da fila.
  if v_goal.status = 'archived' and exists (
    select 1 from public.goals g where g.priority = v_goal.priority and g.status <> 'archived' and g.id <> p_id
  ) then
    update public.goals
       set priority = (select coalesce(max(g.priority), 0) + 1 from public.goals g where g.status <> 'archived')
     where id = p_id;
    select * into v_goal from public.goals where id = p_id;
  end if;
  update public.goals
     set status = case when private.goal_current(v_goal) >= private.goal_target(v_goal) then 'done' else 'active' end
   where id = p_id;
  return private.goal_json(p_id);
end;
$$;

-- ---------------------------------------------------------------- ordenar e duplicar

-- Recebe os ids na nova ordem de prioridade (1 = primeira); os que faltarem vão para o fim, na ordem atual.
-- Devolve as metas na nova ordem. A prioridade é única entre as não arquivadas, então a troca é em duas fases.
create function public.reorder_goals(p_ids uuid[]) returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_listed uuid[];
  v_all uuid[];
  s uuid;
begin
  foreach s in array coalesce(p_ids, '{}') loop
    if not exists (select 1 from public.goals g where g.id = s) then
      perform private.fail_not_found('Meta');
    end if;
  end loop;
  v_listed := array(select u.id from unnest(coalesce(p_ids, '{}')) with ordinality as u (id, n) group by u.id order by min(u.n));
  v_all := v_listed || array(
    select g.id from public.goals g where g.user_id = (select auth.uid()) and g.id <> all (v_listed)
    order by g.priority, g.name, g.id
  );
  update public.goals set priority = priority + 1000000 where user_id = (select auth.uid()) and status <> 'archived';
  update public.goals g set priority = x.pos
    from (select u.id, u.n::int as pos from unnest(v_all) with ordinality as u (id, n)) x
   where g.id = x.id;
  return (select coalesce(jsonb_agg(private.goal_json(g.id) order by g.priority), '[]'::jsonb) from public.goals g);
end;
$$;

-- Copia a configuração com progresso zerado, ativa e na última prioridade. Meta vinculada vira manual (o vínculo
-- traria o progresso junto), com o mesmo alvo.
create function public.duplicate_goal(p_id uuid) returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_goal public.goals;
  v_today date := private.user_today();
  v_linked boolean;
  v_new uuid;
begin
  select * into v_goal from public.goals where id = p_id;
  if not found then
    perform private.fail_not_found('Meta');
  end if;
  v_linked := v_goal.funding_mode in ('linkedInvestments', 'linkedDebt');
  insert into public.goals (
    name, target_amount, initial_amount, deadline, start_date, kind, icon, color, cover, description, funding_mode,
    monthly_contribution, linked_debt_id, milestones, priority, status
  ) values (
    -- O nome tem no máximo 60 caracteres: corta o original para o sufixo caber.
    rtrim(left(v_goal.name, 52)) || ' (cópia)',
    case when v_linked then private.goal_target(v_goal) else v_goal.target_amount end,
    0,
    case
      when v_goal.deadline >= v_today then v_goal.deadline
      else private.date_in_month(
        private.add_months_ym(private.month_of(v_today), 12), extract(day from v_goal.deadline)::int
      )
    end,
    v_today, v_goal.kind, v_goal.icon, v_goal.color, v_goal.cover, v_goal.description,
    case when v_linked then 'manual' else v_goal.funding_mode end,
    case when v_goal.funding_mode = 'monthly' then v_goal.monthly_contribution end,
    null, v_goal.milestones, null, 'active'
  ) returning id into v_new;
  return private.goal_json(v_new);
end;
$$;

-- ---------------------------------------------------------------- categorias

-- Recebe os ids na nova ordem (os que faltarem vão para o fim, na ordem atual). Posições de 0 a n-1.
create function public.reorder_categories(p_ids uuid[]) returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_listed uuid[];
  v_all uuid[];
  s uuid;
begin
  foreach s in array coalesce(p_ids, '{}') loop
    if not exists (select 1 from public.categories c where c.id = s) then
      perform private.fail_not_found('Categoria');
    end if;
  end loop;
  v_listed := array(select u.id from unnest(coalesce(p_ids, '{}')) with ordinality as u (id, n) group by u.id order by min(u.n));
  v_all := v_listed || array(
    select c.id from public.categories c where c.user_id = (select auth.uid()) and c.id <> all (v_listed)
    order by c.position, c.name, c.id
  );
  update public.categories c set position = (x.n - 1)::int
    from (select u.id, u.n from unnest(v_all) with ordinality as u (id, n)) x
   where c.id = x.id;
  return (select coalesce(jsonb_agg(to_jsonb(c) order by c.position, c.name), '[]'::jsonb) from public.categories c);
end;
$$;
