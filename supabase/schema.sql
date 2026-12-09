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

-- ---------------------------------------------------------------------------
-- Histórico de preços: cada pesquisa com resultado fica guardada (app ou automática).
create table if not exists public.precos_hist (
  id bigint generated always as identity primary key,
  vinho_id uuid not null references public.vinhos(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  em timestamptz not null,
  preco_min numeric(10,2), preco_medio numeric(10,2), preco_max numeric(10,2),
  n int not null default 0,
  auto boolean not null default false
);
create index if not exists precos_hist_vinho on public.precos_hist (vinho_id, em);
create index if not exists precos_hist_user on public.precos_hist (user_id);
alter table public.precos_hist enable row level security;
create policy "histórico do próprio" on public.precos_hist for select to authenticated using (user_id = (select auth.uid()));
alter table public.vinhos add column if not exists precos_auto_em timestamptz;

create or replace function public.registar_preco() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.precos_em is not null and new.preco_medio is not null
     and (tg_op = 'INSERT' or new.precos_em > coalesce(old.precos_em, '-infinity'::timestamptz)) then
    insert into public.precos_hist (vinho_id, user_id, em, preco_min, preco_medio, preco_max, n, auto)
    values (new.id, new.user_id, new.precos_em, new.preco_min, new.preco_medio, new.preco_max,
            coalesce((select count(*) from jsonb_array_elements(coalesce(new.precos_fontes,'[]'::jsonb)) f where (f->>'incluido')::boolean), 0),
            coalesce(new.precos_auto_em = new.precos_em, false));
  end if;
  return new;
end $$;
revoke execute on function public.registar_preco() from public, anon, authenticated;
drop trigger if exists vinhos_registar_preco on public.vinhos;
create trigger vinhos_registar_preco after insert or update of precos_em on public.vinhos
  for each row execute function public.registar_preco();

-- Atualização automática: todos os dias às 04:17 UTC a função "rotulo" atualiza até 5 vinhos
-- com preço há mais de 30 dias (≈ uma pesquisa por vinho por mês).
create extension if not exists pg_cron;
create extension if not exists pg_net;
select vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'garrafeira_cron', 'Código da atualização automática de preços')
where not exists (select 1 from vault.secrets where name = 'garrafeira_cron');
create or replace function public.cron_token_ok(t text) returns boolean
language sql security definer set search_path = '' stable as $$
  select exists (select 1 from vault.decrypted_secrets where name = 'garrafeira_cron' and decrypted_secret = t);
$$;
revoke execute on function public.cron_token_ok(text) from public, anon, authenticated;
grant execute on function public.cron_token_ok(text) to service_role;
-- (substituir <PROJETO> e <ANON_KEY>)
-- select cron.schedule('garrafeira-precos', '17 4 * * *', $$
--   select net.http_post(url := 'https://<PROJETO>.supabase.co/functions/v1/rotulo',
--     headers := jsonb_build_object('content-type','application/json','authorization','Bearer <ANON_KEY>',
--       'x-cron-token',(select decrypted_secret from vault.decrypted_secrets where name='garrafeira_cron')),
--     body := '{"acao":"atualizar"}'::jsonb, timeout_milliseconds := 150000); $$);

-- Janela de consumo sugerida por IA: explicação da estimativa (vazio = definida à mão).
alter table public.vinhos add column if not exists janela_auto text;

-- Outras colheitas do mesmo vinho (ação "colheitas" da função): ofertas e data da pesquisa.
-- Usadas na vista "Vender e recomprar" e em "Outras colheitas à venda" na ficha.
alter table public.vinhos add column if not exists colheitas_fontes jsonb not null default '[]'::jsonb;
alter table public.vinhos add column if not exists colheitas_em timestamptz;

-- Preço de lançamento (à mão, ou pelo Google AI Mode via ação "lancamento"): valor, fonte, texto da estimativa
-- (vazio = à mão; "não encontrado: …" = pesquisado sem resultado) e data da pesquisa (uma vez por vinho).
alter table public.vinhos add column if not exists preco_lanc numeric(10,2);
alter table public.vinhos add column if not exists lanc_fonte text;
alter table public.vinhos add column if not exists lanc_info text;
alter table public.vinhos add column if not exists lanc_em timestamptz;

-- Lista de vinhos para comprar (cartão "Para comprar" no início).
create table if not exists public.compras (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  texto       text not null default '',
  ano         int,
  preco_alvo  numeric(10,2),
  notas       text not null default '',
  created_at  timestamptz not null default now()
);
create index if not exists compras_user on public.compras(user_id);
alter table public.compras enable row level security;
drop policy if exists "compras do próprio" on public.compras;
create policy "compras do próprio" on public.compras
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Preço atual posto à mão quando a pesquisa não encontra preço de mercado (o de mercado ganha quando existir).
alter table public.vinhos add column if not exists preco_manual numeric(10,2);
alter table public.vinhos add column if not exists preco_manual_em timestamptz;

-- Lojas que o utilizador tirou à mão da média deste vinho ("não é esta colheita"); a pesquisa respeita-as.
alter table public.vinhos add column if not exists lojas_fora text[] not null default '{}';
