create or replace function private.precios_sede_validos(p_precios jsonb)
returns boolean
language sql
immutable
set search_path to ''
as $function$
  select case
    when p_precios is null or jsonb_typeof(p_precios) <> 'object' then false
    else not exists (
      select 1
      from jsonb_each(p_precios) as precio(practica, valor)
      where case
        when jsonb_typeof(precio.valor) = 'number' then
          (precio.valor #>> '{}')::numeric >= 0
          and (precio.valor #>> '{}')::numeric * 100 = trunc((precio.valor #>> '{}')::numeric * 100)
        else false
      end = false
    )
  end
$function$;

alter table public.sedes
  add column precios jsonb not null default '{}'::jsonb,
  add constraint sedes_precios_validos check (private.precios_sede_validos(precios));

insert into public.sedes (veterinario_id, nombre, direccion, dias_atencion, hora_apertura, hora_cierre)
select
  v.profile_id,
  coalesce(nullif(trim(v.clinica), ''), 'Consultorio'),
  v.direccion_clinica,
  v.dias_atencion,
  v.hora_apertura,
  v.hora_cierre
from public.veterinarios v
where not exists (
  select 1
  from public.sedes s
  where s.veterinario_id = v.profile_id and s.activa
);

comment on column public.sedes.precios is
  'Precios en ARS por práctica para esta sede; se guardan por nombre y la ausencia del nombre significa precio a consultar.';
