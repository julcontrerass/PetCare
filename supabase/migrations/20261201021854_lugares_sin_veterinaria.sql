-- Lugares de atención sin veterinaria (los "de siempre" que precios_consultas_por_sede pasó a filas): son del
-- consultorio propio del veterinario. Se les asigna, los nuevos sin veterinaria la toman por defecto y la regla de la
-- recepción los trata igual por si quedara alguno.
update public.sedes s set clinica_id = m.clinica_id
  from public.clinica_miembros m
 where s.clinica_id is null and m.cuenta_id = s.veterinario_id and m.estado = 'activo'
   and 'titular' = any (m.roles) and 'veterinario' = any (m.roles);

create or replace function private.sede_de_su_veterinaria()
returns trigger
language plpgsql set search_path to '' as $$
begin
  if new.clinica_id is null then
    select m.clinica_id into new.clinica_id from public.clinica_miembros m
     where m.cuenta_id = new.veterinario_id and m.estado = 'activo'
       and 'titular' = any (m.roles) and 'veterinario' = any (m.roles)
     limit 1;
  end if;
  if new.clinica_id is not null and not exists (
    select 1 from public.clinica_miembros m
     where m.clinica_id = new.clinica_id and m.cuenta_id = new.veterinario_id and m.estado = 'activo'
       and 'veterinario' = any (m.roles)) then
    raise exception 'Ese lugar tiene que ser de una veterinaria donde atendés' using errcode = '42501';
  end if;
  return new;
end
$$;

create or replace function private.recep_maneja_turno(p_vet uuid, p_sede uuid)
returns boolean
language sql stable security definer set search_path to '' as $$
  select private.es_recepcion_de(p_vet) and coalesce(
    (select private.permiso_en(s.clinica_id, 'agenda') from public.sedes s where s.id = p_sede and s.clinica_id is not null),
    exists (
      select 1 from public.clinica_miembros t
       where t.cuenta_id = p_vet and t.estado = 'activo' and 'titular' = any (t.roles)
         and private.permiso_en(t.clinica_id, 'agenda')))
$$;
