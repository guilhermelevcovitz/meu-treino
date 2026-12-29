-- Endurecimento pós-auditoria 29/12/2026. Aplicar em QAS antes de produção.
revoke all on table private.keep_alive_runs from anon;
revoke usage on schema private from anon;
create or replace function public.snapshot_training_history()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.user_training_history (user_id, revision, payload)
  values (old.user_id, old.revision, old.payload);
  delete from public.user_training_history
  where user_id = old.user_id
    and id not in (select id from public.user_training_history
                   where user_id = old.user_id order by id desc limit 20);
  return new;
end; $$;
revoke execute on function public.snapshot_training_history() from public, anon, authenticated;
create or replace function public.validate_training_payload()
returns trigger language plpgsql set search_path = '' as $$
begin
  if jsonb_typeof(new.payload) <> 'object'
     or jsonb_typeof(new.payload->'routines') <> 'array'
     or jsonb_typeof(new.payload->'sessions') <> 'array'
     or jsonb_array_length(new.payload->'routines') > 200
     or jsonb_array_length(new.payload->'sessions') > 5000
     or (new.payload ? 'weights' and jsonb_typeof(new.payload->'weights') <> 'object')
     or (new.payload ? 'exercises' and jsonb_typeof(new.payload->'exercises') <> 'array')
     or (new.payload ? 'activities' and jsonb_typeof(new.payload->'activities') <> 'array')
     or pg_catalog.pg_column_size(new.payload) > 2097152 then
    raise exception 'Payload de treino inválido';
  end if;
  if tg_op = 'UPDATE' then
    new.revision := old.revision + 1;
    new.updated_at := pg_catalog.now();
  end if;
  return new;
end; $$;
revoke execute on function public.validate_training_payload() from public, anon, authenticated;
