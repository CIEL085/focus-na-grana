-- Rentabilidade (workflow do N8N): `investments` ganha o indexador.
-- Sem `yield_index` o investimento não é tocado pelo N8N (ações e cripto ficam de fora).
--
-- O front precisa de campos para isso no cadastro de investimento (outro agente):
--   Indexador: Nenhum | CDI | Selic          -> yield_index (null = nenhum)
--   % do indexador (ex.: 100, 110,5)         -> yield_rate (obrigatório quando há indexador)
--   `yield_updated_at` é só leitura (data da última taxa aplicada pelo N8N).
-- Quem muda `current_amount` na mão continua podendo: o N8N parte do valor que estiver lá.

alter table public.investments
  add column yield_index text check (yield_index in ('cdi', 'selic')),
  add column yield_rate numeric(7, 2) check (yield_rate > 0 and yield_rate <= 1000),
  add column yield_updated_at date;

alter table public.investments
  add constraint investments_yield_rate_needed check ((yield_index is null) = (yield_rate is null));

-- Consulta do N8N: só investimentos com indexador (parcial = índice pequeno).
create index investments_yield_idx on public.investments (user_id) where yield_index is not null;
