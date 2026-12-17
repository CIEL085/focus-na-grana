-- Bucket privado `extratos`: o app envia o CSV/OFX da pessoa para `extratos/<user_id>/<arquivo>`.
-- O N8N lê com a chave service_role (ignora a RLS). O app precisa mandar o `contentType` no upload.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'extratos',
  'extratos',
  false,
  5242880, -- 5 MiB: um extrato de vários anos cabe com folga
  array[
    'text/csv',
    'application/csv',
    'text/plain',
    'application/vnd.ms-excel', -- o Windows costuma declarar assim os .csv
    'application/x-ofx',
    'application/ofx',
    'application/vnd.intu.qfx',
    'application/octet-stream' -- alguns navegadores não conhecem .ofx; o que vale é a extensão (política abaixo)
  ]
)
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Cada pessoa só enxerga e grava dentro da própria pasta (`<auth.uid()>/<arquivo>`, um nível só),
-- e só com extensão .csv, .ofx ou .txt. Sem política de update: reenviar é criar outro arquivo.
create policy extratos_select on storage.objects
  for select to authenticated
  using (bucket_id = 'extratos' and split_part(name, '/', 1) = (select auth.uid())::text);

create policy extratos_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'extratos'
    and name ~ '^[0-9a-fA-F-]{36}/[^/]+\.(csv|ofx|txt)$'
    and split_part(name, '/', 1) = (select auth.uid())::text
  );

create policy extratos_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'extratos' and split_part(name, '/', 1) = (select auth.uid())::text);
