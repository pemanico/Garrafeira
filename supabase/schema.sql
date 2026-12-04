-- Garrafeira pessoal — esquema Supabase
-- Corre no SQL Editor do projeto Supabase (uma vez).

create table if not exists public.vinhos (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users(id) on delete cascade,
  nome         text not null default '',
  produtor     text not null default '',
  tipo         text not null default 'tinto'
               check (tipo in ('tinto','branco','rose','espumante','porto','madeira','moscatel','outro')),
  regiao       text not null default '',
  pais         text not null default 'Portugal',
  castas       text not null default '',
  ano          int  check (ano between 1800 and 2200),
  formato      text not null default '75cl',
  qtd          int  not null default 0 check (qtd >= 0),
  localizacao  text not null default '',
  preco        numeric(10,2) check (preco >= 0),
  compra       date,
  loja         text not null default '',
  beber_de     int  check (beber_de between 1800 and 2200),
  beber_ate    int  check (beber_ate between 1800 and 2200),
  nota         smallint not null default 0 check (nota between 0 and 5),
  notas        text not null default '',
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint janela_valida check (beber_de is null or beber_ate is null or beber_de <= beber_ate)
);

create table if not exists public.aberturas (
  id          uuid primary key default gen_random_uuid(),
  vinho_id    uuid not null references public.vinhos(id) on delete cascade,
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  data        date not null default current_date,
  notas       text not null default '',
  created_at  timestamptz not null default now()
);

create index if not exists vinhos_user_idx    on public.vinhos(user_id);
create index if not exists aberturas_vinho_idx on public.aberturas(vinho_id);
create index if not exists aberturas_user_idx  on public.aberturas(user_id);

-- updated_at automático
create or replace function public.set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end $$;

drop trigger if exists vinhos_updated_at on public.vinhos;
create trigger vinhos_updated_at before update on public.vinhos
for each row execute function public.set_updated_at();

-- Segurança: cada utilizador só vê e altera os seus dados
alter table public.vinhos    enable row level security;
alter table public.aberturas enable row level security;

drop policy if exists "vinhos do próprio" on public.vinhos;
create policy "vinhos do próprio" on public.vinhos
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "aberturas do próprio" on public.aberturas;
create policy "aberturas do próprio" on public.aberturas
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.vinhos v where v.id = vinho_id and v.user_id = (select auth.uid()))
  );

-- Preços de mercado (pesquisa a partir do rótulo; preenchidos pela app)
alter table public.vinhos
  add column if not exists preco_min    numeric(10,2) check (preco_min >= 0),
  add column if not exists preco_max    numeric(10,2) check (preco_max >= 0),
  add column if not exists preco_medio  numeric(10,2) check (preco_medio >= 0),
  add column if not exists precos_fontes jsonb not null default '[]'::jsonb,
  add column if not exists precos_em    timestamptz;
-- Resumo por motor (claude / gemini) para comparar
alter table public.vinhos add column if not exists precos_motores jsonb not null default '{}'::jsonb;

-- Foto do rótulo: caminho no bucket privado "rotulos" (<user_id>/<vinho_id>.jpg)
alter table public.vinhos add column if not exists rotulo text;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('rotulos', 'rotulos', false, 2097152, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;
create policy "rotulos: ler os próprios" on storage.objects for select to authenticated
  using (bucket_id = 'rotulos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "rotulos: criar os próprios" on storage.objects for insert to authenticated
  with check (bucket_id = 'rotulos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "rotulos: alterar os próprios" on storage.objects for update to authenticated
  using (bucket_id = 'rotulos' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'rotulos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "rotulos: apagar os próprios" on storage.objects for delete to authenticated
  using (bucket_id = 'rotulos' and (storage.foldername(name))[1] = (select auth.uid())::text);
