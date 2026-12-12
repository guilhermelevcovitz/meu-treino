-- Meu Treino: armazenamento inicial, isolado por usuário.
-- Cada conta possui um único documento JSONB, preservando o formato db atual
-- enquanto a camada de persistência é migrada de forma incremental.

begin;

create table if not exists public.user_training_data (
  user_id uuid primary key references auth.users (id) on delete cascade,
  payload jsonb not null,
  format_version integer not null default 1 check (format_version > 0),
  revision bigint not null default 1 check (revision > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint user_training_data_payload_shape check (
    jsonb_typeof(payload) = 'object'
    and coalesce(jsonb_typeof(payload -> 'routines') = 'array', false)
    and coalesce(jsonb_typeof(payload -> 'sessions') = 'array', false)
  )
);

comment on table public.user_training_data is
  'Snapshot privado dos dados do Meu Treino; uma linha por usuário autenticado.';
comment on column public.user_training_data.payload is
  'Objeto db do app, incluindo routines, sessions, exercises, activities, activityCatalog e weights.';
comment on column public.user_training_data.revision is
  'Revisão monotônica para escrita otimista e detecção de conflitos entre dispositivos.';

alter table public.user_training_data enable row level security;

-- O browser nunca recebe permissão de leitura ou escrita como usuário anônimo.
revoke all on table public.user_training_data from anon, authenticated, public;
grant select, insert, update on table public.user_training_data to authenticated;

drop policy if exists "Users can read their own training data"
  on public.user_training_data;
create policy "Users can read their own training data"
  on public.user_training_data
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can create their own training data"
  on public.user_training_data;
create policy "Users can create their own training data"
  on public.user_training_data
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can update their own training data"
  on public.user_training_data;
create policy "Users can update their own training data"
  on public.user_training_data
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- Não há política nem grant de DELETE: exclusões de conta/dados serão tratadas
-- por um fluxo administrativo explícito, não pelo cliente do navegador.

commit;
