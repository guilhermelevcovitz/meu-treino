-- Histórico de versões no servidor (últimas 20 por usuário) e validação
-- forte do payload. Aplicado em produção em 18/12/2026.
create table if not exists public.user_training_history (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  revision bigint not null,
  payload jsonb not null,
  created_at timestamptz not null default now()
);
alter table public.user_training_history enable row level security;
revoke all on table public.user_training_history from anon, authenticated, public;
grant select on table public.user_training_history to authenticated;
drop policy if exists "Users can read their own history" on public.user_training_history;
create policy "Users can read their own history" on public.user_training_history
  for select to authenticated using ((select auth.uid()) = user_id);

create or replace function public.snapshot_training_history()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.user_training_history (user_id, revision, payload)
  values (old.user_id, old.revision, old.payload);
  delete from public.user_training_history
  where user_id = old.user_id
    and id not in (select id from public.user_training_history
                   where user_id = old.user_id order by id desc limit 20);
  return new;
end; $$;
drop trigger if exists trg_snapshot_training_history on public.user_training_data;
create trigger trg_snapshot_training_history
  before update on public.user_training_data
  for each row execute function public.snapshot_training_history();

create or replace function public.validate_training_payload()
returns trigger language plpgsql set search_path = public as $$
begin
  if jsonb_typeof(new.payload) <> 'object'
     or jsonb_typeof(new.payload->'routines') <> 'array'
     or jsonb_typeof(new.payload->'sessions') <> 'array'
     or (new.payload ? 'weights' and jsonb_typeof(new.payload->'weights') <> 'object')
     or (new.payload ? 'exercises' and jsonb_typeof(new.payload->'exercises') <> 'array')
     or (new.payload ? 'activities' and jsonb_typeof(new.payload->'activities') <> 'array')
     or pg_column_size(new.payload) > 2097152 then
    raise exception 'Payload de treino inválido';
  end if;
  return new;
end; $$;
drop trigger if exists trg_validate_training_payload on public.user_training_data;
create trigger trg_validate_training_payload
  before insert or update on public.user_training_data
  for each row execute function public.validate_training_payload();
