-- Cadastro: ao criar a conta (insert em auth.users) nasce o perfil com os padrões e as categorias/tags padrão
-- (os mesmos de src/mocks/catalog.ts). A conta começa vazia: sem contas, cartões nem lançamentos.

create function private.seed_user_defaults(p_user uuid) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_alimentacao uuid := gen_random_uuid();
  v_transporte uuid := gen_random_uuid();
  v_lazer uuid := gen_random_uuid();
  v_saude uuid := gen_random_uuid();
  v_assinaturas uuid := gen_random_uuid();
begin
  insert into public.categories (id, user_id, name, kind, color, icon, description, position) values
    (gen_random_uuid(), p_user, 'Moradia', 'expense', '#6366F1', 'Home', 'Aluguel, condomínio, energia e internet.', 0),
    (v_alimentacao, p_user, 'Alimentação', 'expense', '#F59E0B', 'UtensilsCrossed', 'Mercado, delivery e restaurantes.', 1),
    (v_transporte, p_user, 'Transporte', 'expense', '#3B82F6', 'Car', 'Combustível, aplicativos e manutenção.', 2),
    (v_lazer, p_user, 'Lazer', 'expense', '#EC4899', 'Popcorn', 'Cinema, passeios e viagens.', 3),
    (v_saude, p_user, 'Saúde', 'expense', '#10B981', 'HeartPulse', 'Plano de saúde, farmácia e consultas.', 4),
    (gen_random_uuid(), p_user, 'Educação', 'expense', '#8B5CF6', 'GraduationCap', 'Cursos, livros e mensalidades.', 5),
    (v_assinaturas, p_user, 'Assinaturas', 'expense', '#06B6D4', 'Tv', 'Streaming, apps e serviços recorrentes.', 6),
    (gen_random_uuid(), p_user, 'Compras', 'expense', '#F97316', 'ShoppingBag', 'Roupas, eletrônicos e presentes.', 7),
    (gen_random_uuid(), p_user, 'Financiamentos', 'expense', '#EF4444', 'Landmark', 'Parcelas de financiamentos e empréstimos.', 8),
    (gen_random_uuid(), p_user, 'Outros', 'expense', '#94A3B8', 'Package', 'Gastos que não cabem nas outras categorias.', 9),
    (gen_random_uuid(), p_user, 'Salário', 'income', '#22C55E', 'Briefcase', 'Salário e 13º.', 10),
    (gen_random_uuid(), p_user, 'Freelas', 'income', '#14B8A6', 'Laptop', 'Trabalhos extras e prestação de serviço.', 11),
    (gen_random_uuid(), p_user, 'Extras', 'income', '#84CC16', 'Gift', 'Reembolsos, vendas e presentes recebidos.', 12),
    (gen_random_uuid(), p_user, 'Investimentos', 'investment', '#38BDF8', 'TrendingUp', 'Aportes e rendimentos.', 13);

  insert into public.tags (user_id, name, color, category_id) values
    (p_user, 'ifood', '#EF4444', v_alimentacao),
    (p_user, 'mercado', '#F59E0B', v_alimentacao),
    (p_user, 'restaurante', '#FB923C', v_alimentacao),
    (p_user, 'padaria', '#FBBF24', v_alimentacao),
    (p_user, 'uber', '#3B82F6', v_transporte),
    (p_user, 'combustível', '#0EA5E9', v_transporte),
    (p_user, 'streaming', '#06B6D4', v_assinaturas),
    (p_user, 'farmácia', '#10B981', v_saude),
    (p_user, 'cinema', '#EC4899', v_lazer),
    (p_user, 'viagem', '#A855F7', null),
    (p_user, 'parcelado', '#64748B', null),
    (p_user, 'essencial', '#22C55E', null);
end;
$$;

create function private.handle_new_user() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text;
begin
  -- Nome de exibição: o que veio no cadastro, senão a parte do e-mail antes do @, senão um padrão.
  v_name := left(
    coalesce(
      nullif(btrim(new.raw_user_meta_data ->> 'display_name'), ''),
      nullif(btrim(split_part(coalesce(new.email, ''), '@', 1)), ''),
      'Minha conta'
    ),
    40
  );
  insert into public.profiles (id, display_name) values (new.id, v_name) on conflict (id) do nothing;
  perform private.seed_user_defaults(new.id);
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- Só o próprio trigger (dono da função) usa estas funções; ninguém as chama pela API.
revoke all on function private.seed_user_defaults(uuid) from public, anon, authenticated;
revoke all on function private.handle_new_user() from public, anon, authenticated;
