-- Cobrar los turnos con el precio que cargó cada lugar (precios_consultas_por_sede). El cobro es una venta más de la
-- veterinaria: tiene su número de comprobante, entra en el resumen y en las ventas, y se puede anular. Cada turno se
-- cobra una sola vez (si la venta se anula, se puede volver a cobrar). Si el lugar no tiene precio para ese servicio,
-- quien cobra lo escribe.
-- Cobran la recepción, la titularidad y la administración de la veterinaria (todos los turnos de sus lugares) y el
-- veterinario sus propios turnos.
alter table public.ventas add column turno_id uuid references public.turnos(id) on delete set null;
create unique index ventas_un_cobro_por_turno on public.ventas (turno_id) where turno_id is not null and estado <> 'anulada';

create function private.puede_cobrar_turno(p_clinica uuid, p_vet uuid)
returns boolean
language sql stable security definer set search_path to '' as $$
  select private.permiso_en(p_clinica, 'agenda')
      or (p_vet = (select auth.uid()) and private.permiso_en(p_clinica, 'ventas'))
$$;
revoke all on function private.puede_cobrar_turno(uuid, uuid) from public, anon;
grant execute on function private.puede_cobrar_turno(uuid, uuid) to authenticated;

-- El precio de un servicio en un lugar; null si no lo cargó ("a consultar").
create function private.precio_en_lugar(p_precios jsonb, p_servicio text)
returns numeric
language sql immutable set search_path to '' as $$
  select case when jsonb_typeof(p_precios -> p_servicio) = 'number' then (p_precios ->> p_servicio)::numeric end
$$;

-- Los turnos de los lugares de la veterinaria que faltan cobrar: los de hoy y los completados de los últimos 60 días.
create function public.turnos_por_cobrar(p_clinica uuid)
returns table (turno_id uuid, fecha date, hora time, estado text, mascota text, dueno text, veterinario text,
               servicio text, lugar text, precio numeric)
language sql stable security definer set search_path to '' as $$
  with hoy as (select (now() at time zone 'America/Argentina/Buenos_Aires')::date as d)
  select t.id, t.fecha, t.hora, t.estado::text, m.nombre, coalesce(d.nombre, m.propietario_nombre), v.nombre,
         t.categoria, s.nombre, private.precio_en_lugar(s.precios, t.categoria)
    from public.turnos t
    join public.sedes s on s.id = t.sede_id and s.clinica_id = p_clinica
    join public.mascotas m on m.id = t.mascota_id
    left join public.profiles d on d.id = m.dueno_id
    left join public.profiles v on v.id = t.veterinario_id
    cross join hoy
   where t.estado <> 'cancelado'
     and (t.fecha = hoy.d or (t.estado = 'completado' and t.fecha between hoy.d - 60 and hoy.d))
     and private.puede_cobrar_turno(p_clinica, t.veterinario_id)
     and not exists (select 1 from public.ventas x where x.turno_id = t.id and x.estado <> 'anulada')
   order by t.fecha desc, t.hora desc
$$;

create function public.cobrar_turno(p_turno uuid, p_medio_pago text, p_precio numeric default null, p_nota text default null)
returns table (id uuid, numero integer, total numeric)
language plpgsql security definer set search_path to '' as $$
declare
  t record;
  v_precio numeric;
  v record;
begin
  select tu.id, tu.categoria, tu.estado::text as estado, tu.veterinario_id, s.clinica_id, s.precios, m.nombre as mascota,
         coalesce(d.nombre, m.propietario_nombre) as dueno
    into t
    from public.turnos tu
    join public.sedes s on s.id = tu.sede_id
    join public.mascotas m on m.id = tu.mascota_id
    left join public.profiles d on d.id = m.dueno_id
   where tu.id = p_turno;
  if not found or t.clinica_id is null then
    raise exception 'Ese turno no es de una veterinaria' using errcode = 'P0002';
  end if;
  if not private.puede_cobrar_turno(t.clinica_id, t.veterinario_id) then
    raise exception 'No podés cobrar este turno' using errcode = '42501';
  end if;
  if t.estado = 'cancelado' then
    raise exception 'El turno está cancelado' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.ventas x where x.turno_id = p_turno and x.estado <> 'anulada') then
    raise exception 'Ese turno ya está cobrado' using errcode = '23505';
  end if;
  v_precio := coalesce(p_precio, private.precio_en_lugar(t.precios, t.categoria));
  if v_precio is null then
    raise exception 'Ese lugar no tiene precio para %: escribilo para cobrar', t.categoria using errcode = 'P0001';
  end if;
  select r.id, r.numero, r.total into v
    from public.registrar_venta(
      t.clinica_id,
      jsonb_build_array(jsonb_build_object('descripcion', left(t.categoria || ' · ' || t.mascota, 120), 'precio', v_precio, 'cantidad', 1)),
      p_medio_pago, t.dueno, p_nota) r;
  update public.ventas set turno_id = p_turno where ventas.id = v.id;
  return query select v.id, v.numero, v.total;
end
$$;

revoke all on function public.turnos_por_cobrar(uuid) from public, anon;
revoke all on function public.cobrar_turno(uuid, text, numeric, text) from public, anon;
grant execute on function public.turnos_por_cobrar(uuid) to authenticated;
grant execute on function public.cobrar_turno(uuid, text, numeric, text) to authenticated;
