-- Importação de extrato (Etapa 7c): a pessoa revisou as linhas de `import_rows` e confirma.
-- É AQUI que as linhas viram lançamentos (o N8N nunca grava em `transactions`).
--
-- Contrato: docs/fase-2/agentes/automacoes.md §3.5.
--   security invoker (vale a RLS de quem chama), uma transação, só job `ready` da própria pessoa.
--   P0V01  validação (hint = campo)   P0C01  conflito   P0N01  importação não encontrada (ou de outra pessoa)
--
-- Reaproveita `private.create_one_transaction` (a mesma rotina de `create_transactions`): categoria de despesa para
-- saída e de receita para entrada, conta não arquivada etc. continuam valendo.
--
-- `p_invert_signs`: extratos de cartão de crédito trazem as compras como valor positivo; com `true` o sinal de todas
-- as linhas é invertido antes de decidir se é entrada ou saída (o valor gravado em `import_rows` não muda).
--
-- Deduplicação: pula a linha que já tem lançamento na mesma conta, mesma data, mesmo valor, mesmo sentido (entrada ou
-- saída) e mesma descrição (sem diferenciar maiúsculas). Só compara com lançamentos que JÁ existiam: duas linhas
-- iguais no mesmo extrato (dois cafés iguais no dia) entram as duas. `transactions` não tem coluna de id externo.
--
-- Devolve `{ created, skipped, ignored }`: lançamentos criados, linhas puladas por já existirem e linhas desmarcadas.

create function public.confirm_import(
  p_job_id uuid,
  p_account_id uuid,
  p_payment_method text default 'pix',
  p_invert_signs boolean default false
) returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_job record;
  v_acc record;
  v_row record;
  v_amount bigint;
  v_kind text;
  v_description text;
  v_items jsonb := '[]'::jsonb;
  v_item jsonb;
  v_selected int := 0;
  v_ignored int;
  v_missing int := 0;
  v_skipped int := 0;
  v_created int := 0;
begin
  if p_job_id is null then
    perform private.fail_validation('jobId', 'Identificador obrigatório.');
  end if;
  if p_account_id is null then
    perform private.fail_validation('accountId', 'Escolha a conta que vai receber os lançamentos.');
  end if;
  if p_payment_method is null or p_payment_method not in ('pix', 'debit', 'cash') then
    perform private.fail_validation('paymentMethod', 'Forma de pagamento inválida para um extrato.');
  end if;

  -- Trava o job: duas confirmações ao mesmo tempo esperam uma pela outra e a segunda já o encontra `confirmed`.
  select j.status into v_job from public.import_jobs j where j.id = p_job_id for update;
  if not found then
    perform private.fail_not_found('Importação');
  end if;
  if v_job.status = 'confirmed' then
    perform private.fail_conflict('Esta importação já foi confirmada.');
  end if;
  if v_job.status <> 'ready' then
    perform private.fail_conflict('Esta importação ainda não está pronta para ser confirmada.');
  end if;

  select a.archived into v_acc from public.accounts a where a.id = p_account_id;
  if not found then
    perform private.fail_validation('accountId', 'Conta não encontrada.');
  end if;
  if v_acc.archived then
    perform private.fail_validation('accountId', 'Esta conta está arquivada.');
  end if;

  select count(*) into v_ignored from public.import_rows r where r.job_id = p_job_id and not r.selected;

  for v_row in
    select r.date, r.description, r.amount, r.category_id, c.kind as category_kind, c.archived as category_archived
    from public.import_rows r
    left join public.categories c on c.id = r.category_id
    where r.job_id = p_job_id and r.selected
    order by r.position
  loop
    v_selected := v_selected + 1;
    v_amount := case when p_invert_signs then -v_row.amount else v_row.amount end;
    v_kind := case when v_amount < 0 then 'variable' else 'income' end;

    -- Sem categoria, arquivada ou de tipo errado para o sentido da linha (despesa x receita).
    if v_row.category_id is null
      or v_row.category_archived
      or (v_kind = 'income') <> (v_row.category_kind = 'income')
    then
      v_missing := v_missing + 1;
      continue;
    end if;

    v_description := left(btrim(v_row.description), 120);
    if exists (
      select 1 from public.transactions t
      where t.account_id = p_account_id
        and t.date = v_row.date
        and t.amount = abs(v_amount)
        and (t.kind = 'income') = (v_kind = 'income')
        and lower(t.description) = lower(v_description)
    ) then
      v_skipped := v_skipped + 1;
      continue;
    end if;

    v_items := v_items || jsonb_build_object(
      'kind', v_kind,
      'amount', abs(v_amount),
      'date', v_row.date,
      'description', v_description,
      'category_id', v_row.category_id,
      'payment_method', p_payment_method,
      'account_id', p_account_id,
      'status', 'paid'
    );
  end loop;

  if v_selected = 0 then
    perform private.fail_validation('rows', 'Marque ao menos um lançamento para importar.');
  end if;
  if v_missing > 0 then
    perform private.fail_validation(
      'categoryId',
      case when v_missing = 1
        then 'Escolha a categoria de 1 lançamento antes de confirmar.'
        else format('Escolha a categoria de %s lançamentos antes de confirmar.', v_missing)
      end
    );
  end if;

  for v_item in select value from jsonb_array_elements(v_items) loop
    perform private.create_one_transaction(v_item);
    v_created := v_created + 1;
  end loop;

  update public.import_jobs set status = 'confirmed' where id = p_job_id;

  return jsonb_build_object('created', v_created, 'skipped', v_skipped, 'ignored', v_ignored);
end;
$$;

revoke all on function public.confirm_import(uuid, uuid, text, boolean) from public, anon;
grant execute on function public.confirm_import(uuid, uuid, text, boolean) to authenticated, service_role;
