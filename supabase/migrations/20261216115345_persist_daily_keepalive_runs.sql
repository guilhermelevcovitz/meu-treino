-- Registro persistente das execuções do heartbeat do Meu Treino.
-- Uma linha por dia UTC, com quantidade de execuções e última confirmação.
-- O schema private não é exposto pela Data API; o RPC público só grava a data corrente.

begin;

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to anon;

create table if not exists private.keep_alive_runs (
  heartbeat_date date primary key,
  first_run_at timestamptz not null,
  last_run_at timestamptz not null,
  run_count integer not null default 1 check (run_count > 0),
  constraint keep_alive_runs_date_check check (
    heartbeat_date = (first_run_at at time zone 'UTC')::date
  )
);

comment on table private.keep_alive_runs is
  'Registro diário de execuções do heartbeat externo do Meu Treino (UTC).';

alter table private.keep_alive_runs enable row level security;

revoke all on table private.keep_alive_runs from public;
grant select, insert, update on table private.keep_alive_runs to anon;

drop policy if exists "Heartbeat can read today's run" on private.keep_alive_runs;
create policy "Heartbeat can read today's run"
  on private.keep_alive_runs
  for select to anon
  using (heartbeat_date = (pg_catalog.now() at time zone 'UTC')::date);

drop policy if exists "Heartbeat can create today's run" on private.keep_alive_runs;
create policy "Heartbeat can create today's run"
  on private.keep_alive_runs
  for insert to anon
  with check (heartbeat_date = (pg_catalog.now() at time zone 'UTC')::date);

drop policy if exists "Heartbeat can update today's run" on private.keep_alive_runs;
create policy "Heartbeat can update today's run"
  on private.keep_alive_runs
  for update to anon
  using (heartbeat_date = (pg_catalog.now() at time zone 'UTC')::date)
  with check (heartbeat_date = (pg_catalog.now() at time zone 'UTC')::date);

create or replace function public.keep_alive()
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_now timestamptz := pg_catalog.now();
  v_date date := (v_now at time zone 'UTC')::date;
  v_run_count integer;
begin
  insert into private.keep_alive_runs as heartbeat (
    heartbeat_date, first_run_at, last_run_at, run_count
  )
  values (v_date, v_now, v_now, 1)
  on conflict (heartbeat_date) do update
    set last_run_at = excluded.last_run_at,
        run_count = heartbeat.run_count + 1
  returning run_count into v_run_count;

  return pg_catalog.jsonb_build_object(
    'status', 'ok',
    'checked_at', v_now,
    'checked_date', v_date,
    'run_count', v_run_count
  );
end;
$function$;

revoke all on function public.keep_alive() from public, authenticated;
grant execute on function public.keep_alive() to anon;

commit;
