-- Limites de domínio dos edge cases de 30/12/2026.
-- Aplicar primeiro no QAS, validar com scripts/test-qas.mjs e só depois em produção.
-- O cliente conta grafemas e aplica o limite exato; o servidor conta code points
-- com folga para emoji composto e barra abuso/absurdo como autoridade final.
create or replace function public.validate_training_payload()
returns trigger language plpgsql set search_path = '' as $$
declare
  item jsonb;
  sub jsonb;
  set_item jsonb;
  weight_key text;
  weight_value jsonb;
begin
  if jsonb_typeof(new.payload) <> 'object'
     or jsonb_typeof(new.payload->'routines') <> 'array'
     or jsonb_typeof(new.payload->'sessions') <> 'array'
     or jsonb_array_length(new.payload->'routines') > 200
     or jsonb_array_length(new.payload->'sessions') > 5000
     or (new.payload ? 'weights' and jsonb_typeof(new.payload->'weights') <> 'object')
     or (new.payload ? 'exercises' and (jsonb_typeof(new.payload->'exercises') <> 'array' or jsonb_array_length(new.payload->'exercises') > 2000))
     or (new.payload ? 'activities' and (jsonb_typeof(new.payload->'activities') <> 'array' or jsonb_array_length(new.payload->'activities') > 5000))
     or (new.payload ? 'activityCatalog' and (jsonb_typeof(new.payload->'activityCatalog') <> 'array' or jsonb_array_length(new.payload->'activityCatalog') > 500))
     or pg_catalog.pg_column_size(new.payload) > 2097152 then
    raise exception 'Payload de treino inválido';
  end if;

  -- IDs positivos e únicos nas coleções principais.
  if exists (
    select 1 from jsonb_array_elements(new.payload->'routines') r
    where jsonb_typeof(r) <> 'object' or jsonb_typeof(r->'id') <> 'number'
       or (r->>'id')::numeric <= 0 or (r->>'id')::numeric <> trunc((r->>'id')::numeric)
  ) or exists (
    select 1 from jsonb_array_elements(new.payload->'routines') r
    group by r->>'id' having count(*) > 1
  ) or exists (
    select 1 from jsonb_array_elements(new.payload->'sessions') s
    where jsonb_typeof(s) <> 'object' or jsonb_typeof(s->'id') <> 'number'
       or (s->>'id')::numeric <= 0 or (s->>'id')::numeric <> trunc((s->>'id')::numeric)
  ) or exists (
    select 1 from jsonb_array_elements(new.payload->'sessions') s
    group by s->>'id' having count(*) > 1
  ) then
    raise exception 'IDs duplicados ou inválidos';
  end if;

  for item in select * from jsonb_array_elements(coalesce(new.payload->'exercises', '[]'::jsonb)) loop
    if jsonb_typeof(item) <> 'object'
       or jsonb_typeof(item->'name') <> 'string'
       or char_length(btrim(item->>'name')) not between 1 and 640
       or (item ? 'notes' and (jsonb_typeof(item->'notes') <> 'string' or char_length(item->>'notes') > 4000)) then
      raise exception 'Exercício inválido';
    end if;
  end loop;

  for item in select * from jsonb_array_elements(coalesce(new.payload->'activityCatalog', '[]'::jsonb)) loop
    if jsonb_typeof(item) <> 'object'
       or jsonb_typeof(item->'name') <> 'string'
       or char_length(btrim(item->>'name')) not between 1 and 640 then
      raise exception 'Atividade do catálogo inválida';
    end if;
  end loop;

  for item in select * from jsonb_array_elements(new.payload->'routines') loop
    if jsonb_typeof(item) <> 'object'
       or jsonb_typeof(item->'name') <> 'string'
       or char_length(btrim(item->>'name')) not between 1 and 480
       or jsonb_typeof(item->'exercises') <> 'array'
       or jsonb_array_length(item->'exercises') > 100 then
      raise exception 'Ficha inválida';
    end if;
    for sub in select * from jsonb_array_elements(item->'exercises') loop
      if jsonb_typeof(sub) <> 'object'
         or jsonb_typeof(sub->'name') <> 'string'
         or char_length(btrim(sub->>'name')) not between 1 and 640
         or (sub ? 'setCount' and (
              jsonb_typeof(sub->'setCount') <> 'number'
              or (sub->>'setCount')::numeric not between 1 and 10
              or (sub->>'setCount')::numeric <> trunc((sub->>'setCount')::numeric))) then
        raise exception 'Exercício da ficha inválido';
      end if;
    end loop;
  end loop;

  for item in select * from jsonb_array_elements(new.payload->'sessions') loop
    begin
      if jsonb_typeof(item) <> 'object'
         or jsonb_typeof(item->'startedAt') <> 'string'
         or (item->>'startedAt')::timestamptz < timestamptz '1900-01-01'
         or (item->>'startedAt')::timestamptz > pg_catalog.now() + interval '1 day'
         or (item ? 'routineName' and (jsonb_typeof(item->'routineName') <> 'string' or char_length(btrim(item->>'routineName')) not between 1 and 480))
         or jsonb_typeof(item->'exercises') <> 'array'
         or jsonb_array_length(item->'exercises') > 100 then
        raise exception 'Treino inválido';
      end if;
    exception when invalid_datetime_format or datetime_field_overflow then
      raise exception 'Data de treino inválida';
    end;
    for sub in select * from jsonb_array_elements(item->'exercises') loop
      if jsonb_typeof(sub) <> 'object'
         or jsonb_typeof(sub->'name') <> 'string'
         or char_length(btrim(sub->>'name')) not between 1 and 640
         or jsonb_typeof(sub->'sets') <> 'array'
         or jsonb_array_length(sub->'sets') > 10 then
        raise exception 'Exercício do treino inválido';
      end if;
      for set_item in select * from jsonb_array_elements(sub->'sets') loop
        if jsonb_typeof(set_item) <> 'object'
           or jsonb_typeof(set_item->'weight') <> 'number'
           or (set_item->>'weight')::numeric not between 0 and 2000
           or (set_item->>'weight')::numeric * 1000 <> trunc((set_item->>'weight')::numeric * 1000)
           or jsonb_typeof(set_item->'reps') <> 'number'
           or (set_item->>'reps')::numeric not between 0 and 1000
           or (set_item->>'reps')::numeric <> trunc((set_item->>'reps')::numeric) then
          raise exception 'Série inválida';
        end if;
      end loop;
    end loop;
  end loop;

  for item in select * from jsonb_array_elements(coalesce(new.payload->'activities', '[]'::jsonb)) loop
    begin
      if jsonb_typeof(item) <> 'object'
         or jsonb_typeof(item->'type') <> 'string'
         or char_length(btrim(item->>'type')) not between 1 and 640
         or jsonb_typeof(item->'date') <> 'string'
         or (item->>'date')::date < date '1900-01-01'
         or (item->>'date')::date > current_date
         or jsonb_typeof(item->'duration') <> 'number'
         or (item->>'duration')::numeric not between 1 and 1440
         or (item->>'duration')::numeric <> trunc((item->>'duration')::numeric)
         or (item ? 'distance' and item->'distance' <> 'null'::jsonb and (
              jsonb_typeof(item->'distance') <> 'number'
              or (item->>'distance')::numeric not between 0 and 1000
              or (item->>'distance')::numeric * 100 <> trunc((item->>'distance')::numeric * 100)))
         or (item ? 'calories' and item->'calories' <> 'null'::jsonb and (
              jsonb_typeof(item->'calories') <> 'number'
              or (item->>'calories')::numeric not between 0 and 20000
              or (item->>'calories')::numeric <> trunc((item->>'calories')::numeric)))
         or (item ? 'notes' and (jsonb_typeof(item->'notes') <> 'string' or char_length(item->>'notes') > 8000)) then
        raise exception 'Atividade inválida';
      end if;
    exception when invalid_datetime_format or datetime_field_overflow then
      raise exception 'Data de atividade inválida';
    end;
  end loop;

  for weight_key, weight_value in select * from jsonb_each(coalesce(new.payload->'weights', '{}'::jsonb)) loop
    begin
      if weight_key::date < date '1900-01-01'
         or weight_key::date > current_date
         or jsonb_typeof(weight_value) <> 'number'
         or weight_value::text::numeric not between 1 and 1000
         or weight_value::text::numeric * 10 <> trunc(weight_value::text::numeric * 10) then
        raise exception 'Peso inválido';
      end if;
    exception when invalid_datetime_format or datetime_field_overflow then
      raise exception 'Data de peso inválida';
    end;
  end loop;

  if tg_op = 'UPDATE' then
    new.revision := old.revision + 1;
    new.updated_at := pg_catalog.now();
  end if;
  return new;
end; $$;
revoke execute on function public.validate_training_payload() from public, anon, authenticated;
