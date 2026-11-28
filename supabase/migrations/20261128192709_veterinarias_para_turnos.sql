-- Al sacar un turno el dueño puede elegir primero la veterinaria y adentro el veterinario. Para eso necesita los datos
-- públicos de las veterinarias aprobadas (nombre, dirección, teléfono y logo); la tabla clinicas no la ve. Solo las
-- que tienen algún veterinario activo atendiendo ahí. Nada del equipo, el CUIT ni las habilitaciones.
create function public.veterinarias_para_turnos()
returns table (id uuid, nombre text, direccion text, telefono text, logo_path text)
language sql stable security definer set search_path to '' as $$
  select c.id, c.nombre, c.direccion, c.telefono, c.logo_path
    from public.clinicas c
   where c.activa and c.revision = 'aprobada' and (select auth.uid()) is not null
     and exists (select 1 from public.sedes s where s.clinica_id = c.id and s.activa and private.es_vet_activo(s.veterinario_id))
   order by c.nombre
$$;
revoke all on function public.veterinarias_para_turnos() from public, anon;
grant execute on function public.veterinarias_para_turnos() to authenticated;
