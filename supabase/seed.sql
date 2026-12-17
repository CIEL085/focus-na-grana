-- Como roda como superusuário (sem RLS), toda busca por catálogo filtra o user_id de propósito.
-- Dados de desenvolvimento: duas contas 100% fictícias, com um pouco de histórico. Roda só no Supabase LOCAL
-- (`supabase db reset`), nunca no projeto remoto. Login dos dois: e-mail abaixo e a senha "teste1234" (só local).
-- Tudo passa pelas mesmas RPCs do app, então o seed também prova que elas funcionam. As datas são relativas a hoje.

do $$
declare
  v_alex uuid := '00000000-0000-4000-8000-0000000000a1';
  v_bia uuid := '00000000-0000-4000-8000-0000000000b2';
  v_u uuid;
  v_today date := current_date;
  v_acc uuid;
  v_acc2 uuid;
  v_card uuid;
  v_food uuid;
  v_home uuid;
  v_salary uuid;
  v_inv uuid;
  v_debt jsonb;
  v_goal jsonb;
  v_pm text;
begin
  -- 1) Contas de acesso (o trigger de cadastro cria o perfil, as categorias e as tags).
  for v_u, v_pm in select * from (values (v_alex, 'alex@exemplo.test'), (v_bia, 'bia@exemplo.test')) as t (id, email) loop
    insert into auth.users (
      instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, email_change, email_change_token_new, recovery_token
    ) values (
      '00000000-0000-0000-0000-000000000000', v_u, 'authenticated', 'authenticated', v_pm,
      extensions.crypt('teste1234', extensions.gen_salt('bf')), now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      jsonb_build_object('display_name', case when v_u = v_alex then 'Alex Exemplo' else 'Bia Exemplo' end),
      now(), now(), '', '', '', ''
    );
    insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    values (gen_random_uuid(), v_u, v_u::text, jsonb_build_object('sub', v_u::text, 'email', v_pm), 'email', now(), now(), now());
  end loop;

  -- 2) Alex: duas contas, um cartão, histórico de 3 meses, dívida, investimento e meta.
  perform set_config('request.jwt.claim.sub', v_alex::text, true);
  insert into public.accounts (name, type, institution, initial_balance, color, icon)
    values ('Conta corrente', 'checking', 'Banco Exemplo', 250000, '#3b82f6', 'Landmark') returning id into v_acc;
  insert into public.accounts (name, type, institution, initial_balance, color, icon)
    values ('Reserva', 'savings', 'Banco Exemplo', 800000, '#22c55e', 'PiggyBank') returning id into v_acc2;
  insert into public.cards (nickname, bank, brand, last4, credit_limit, closing_day, due_day, texture)
    values ('Cartão Aurora', 'Banco Exemplo', 'visa', '4242', 600000, 25, 5, 'black') returning id into v_card;
  select id into v_food from public.categories where user_id = v_alex and name = 'Alimentação';
  select id into v_home from public.categories where user_id = v_alex and name = 'Moradia';
  select id into v_salary from public.categories where user_id = v_alex and name = 'Salário';

  perform public.create_transactions(jsonb_build_array(
    jsonb_build_object('kind','income','amount',450000,'date',v_today - 60,'description','Salário','category_id',v_salary,'payment_method','pix','account_id',v_acc),
    jsonb_build_object('kind','income','amount',450000,'date',v_today - 30,'description','Salário','category_id',v_salary,'payment_method','pix','account_id',v_acc),
    jsonb_build_object('kind','fixed','amount',120000,'date',v_today - 58,'description','Aluguel','category_id',v_home,'payment_method','pix','account_id',v_acc),
    jsonb_build_object('kind','fixed','amount',120000,'date',v_today - 28,'description','Aluguel','category_id',v_home,'payment_method','pix','account_id',v_acc),
    jsonb_build_object('kind','variable','amount',18990,'date',v_today - 20,'description','Mercado do mês','category_id',v_food,'payment_method','debit','account_id',v_acc),
    jsonb_build_object('kind','variable','amount',5490,'date',v_today - 6,'description','Padaria','category_id',v_food,'payment_method','debit','account_id',v_acc),
    jsonb_build_object('kind','variable','amount',240000,'date',v_today - 45,'description','Notebook','category_id',v_home,'payment_method','credit','card_id',v_card,'installments',6),
    jsonb_build_object('kind','variable','amount',8700,'date',v_today - 3,'description','Jantar fora','category_id',v_food,'payment_method','credit','card_id',v_card)
  ));

  insert into public.investments (name, type, institution, invested_amount, current_amount, date, liquidity)
    values ('CDB Exemplo', 'cdb', 'Banco Exemplo', 500000, 512300, v_today - 90, 'daily') returning id into v_inv;
  v_debt := public.create_debt(jsonb_build_object(
    'name', 'Financiamento da moto', 'type', 'installment', 'installment_amount', 35000, 'installments_total', 12,
    'installments_paid', 2, 'due_day', 10, 'category_id', v_home));
  perform public.pay_debt_installment((v_debt ->> 'id')::uuid, v_acc);
  v_goal := public.create_goal(jsonb_build_object(
    'name', 'Viagem de fim de ano', 'target_amount', 600000, 'deadline', v_today + 300, 'kind', 'trip', 'icon', 'Plane',
    'color', '#f59e0b', 'funding_mode', 'manual'));
  perform public.add_goal_contribution((v_goal ->> 'id')::uuid, 50000, v_today - 15, 'Primeiro aporte');
  perform public.add_goal_contribution((v_goal ->> 'id')::uuid, 30000, v_today - 2, null);
  perform public.transfer_between_accounts(v_acc, v_acc2, 100000, v_today - 10, 'Reserva do mês');

  -- 3) Bia: uma conta e poucos lançamentos (para conferir que as contas não se misturam).
  perform set_config('request.jwt.claim.sub', v_bia::text, true);
  insert into public.accounts (name, type, institution, initial_balance, color, icon)
    values ('Conta Bia', 'checking', 'Banco Exemplo', 120000, '#a855f7', 'Wallet') returning id into v_acc;
  select id into v_food from public.categories where user_id = v_bia and name = 'Alimentação';
  select id into v_salary from public.categories where user_id = v_bia and name = 'Salário';
  perform public.create_transactions(jsonb_build_array(
    jsonb_build_object('kind','income','amount',300000,'date',v_today - 25,'description','Salário','category_id',v_salary,'payment_method','pix','account_id',v_acc),
    jsonb_build_object('kind','variable','amount',12300,'date',v_today - 4,'description','Feira','category_id',v_food,'payment_method','pix','account_id',v_acc)
  ));

  perform set_config('request.jwt.claim.sub', '', true);
end;
$$;
