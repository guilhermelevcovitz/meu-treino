-- Registro de uso autenticado e endpoint de heartbeat somente leitura.
-- A tabela é isolada por usuário e não armazena dados do treino.

begin;

create table if not exists public.user_activity (
  user_id uuid primary key references auth.users (id) on delete cascade,
  last_seen_at timestamptz not null default now()
);

comment on table public.user_activity is
  'Último uso autenticado do Meu Treino; uma linha por usuário, sem dados de treino.';

alter table public.user_activity enable row level security;

revoke all on table public.user_activity from anon, public;
grant select (user_id, last_seen_at),
      insert (user_id, last_seen_at),
      update (last_seen_at)
on public.user_activity to authenticated;

drop policy if exists "Users can read their own activity" on public.user_activity;
create policy "Users can read their own activity"
  on public.user_activity
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can create their own activity" on public.user_activity;
create policy "Users can create their own activity"
  on public.user_activity
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can update their own activity" on public.user_activity;
create policy "Users can update their own activity"
  on public.user_activity
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create or replace function public.record_user_activity()
returns timestamptz
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_last_seen_at timestamptz;
begin
  if v_user_id is null then
    raise exception 'Authentication required'
      using errcode = '28000';
  end if;

  insert into public.user_activity as activity (user_id, last_seen_at)
  values (v_user_id, pg_catalog.now())
  on conflict (user_id) do update
    set last_seen_at = excluded.last_seen_at
    where activity.last_seen_at < (pg_catalog.now() - interval '6 hours')
  returning activity.last_seen_at into v_last_seen_at;

  if v_last_seen_at is null then
    select activity.last_seen_at
      into v_last_seen_at
      from public.user_activity as activity
      where activity.user_id = v_user_id;
  end if;

  return v_last_seen_at;
end;
$function$;

revoke all on function public.record_user_activity() from public, anon;
grant execute on function public.record_user_activity() to authenticated;

create or replace function public.keep_alive()
returns jsonb
language sql
stable
set search_path = ''
as $function$
  select pg_catalog.jsonb_build_object(
    'status', 'ok',
    'checked_at', pg_catalog.now()
  );
$function$;

revoke all on function public.keep_alive() from public, anon, authenticated;
grant execute on function public.keep_alive() to anon, authenticated;

commit;
