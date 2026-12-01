-- Los turnos sin lugar (los del consultorio "de siempre", de antes de que cada lugar fuera una fila) también se cobran:
-- son del lugar más antiguo que el veterinario tiene en su propio consultorio (donde es titular), con sus precios.
create function private.sede_del_turno(p_sede uuid, p_vet uuid)
returns uuid
language sql stable security definer set search_path to '' as $$
  select coalesce(p_sede, (
    select s.id from public.sedes s
      join public.clinica_miembros m on m.clinica_id = s.clinica_id and m.cuenta_id = p_vet
     where s.veterinario_id = p_vet and m.estado = 'activo' and 'titular' = any (m.roles)
     order by s.created_at
     limit 1))
$$;
revoke all on function private.sede_del_turno(uuid, uuid) from public, anon;
grant execute on function private.sede_del_turno(uuid, uuid) to authenticated;

create or replace function public.turnos_por_cobrar(p_clinica uuid)
returns table (turno_id uuid, fecha date, hora time, estado text, mascota text, dueno text, veterinario text,
               servicio text, lugar text, precio numeric)
language sql stable security definer set search_path to '' as $$
  with hoy as (select (now() at time zone 'America/Argentina/Buenos_Aires')::date as d)
  select t.id, t.fecha, t.hora, t.estado::text, m.nombre, coalesce(d.nombre, m.propietario_nombre), v.nombre,
         t.categoria, s.nombre, private.precio_en_lugar(s.precios, t.categoria)
    from public.turnos t
    cross join hoy
    join public.sedes s on s.id = private.sede_del_turno(t.sede_id, t.veterinario_id) and s.clinica_id = p_clinica
    join public.mascotas m on m.id = t.mascota_id
    left join public.profiles d on d.id = m.dueno_id
    left join public.profiles v on v.id = t.veterinario_id
   where t.estado <> 'cancelado'
     and (t.fecha = hoy.d or (t.estado = 'completado' and t.fecha between hoy.d - 60 and hoy.d))
     and private.puede_cobrar_turno(p_clinica, t.veterinario_id)
     and not exists (select 1 from public.ventas x where x.turno_id = t.id and x.estado <> 'anulada')
   order by t.fecha desc, t.hora desc
$$;

create or replace function public.cobrar_turno(p_turno uuid, p_medio_pago text, p_precio numeric default null, p_nota text default null)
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
    join public.sedes s on s.id = private.sede_del_turno(tu.sede_id, tu.veterinario_id)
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
