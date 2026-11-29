-- Estadísticas del veterinario entre dos fechas: sus turnos (atendidos, cancelados y sin cerrar), los pacientes que
-- atendió (y cuántos fueron nuevos), los servicios más pedidos, los días y las horas con más turnos, mes a mes, y lo que
-- vendió él en el mostrador. Solo sus propios números: nada de otros veterinarios ni datos de los dueños.
create function public.estadisticas_veterinario(p_desde date, p_hasta date)
returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare
  yo uuid := (select auth.uid());
  hoy date := (now() at time zone 'America/Argentina/Buenos_Aires')::date;
  r jsonb;
begin
  if yo is null or not private.es_vet_activo(yo) then
    raise exception 'Solo los veterinarios ven sus estadísticas' using errcode = '42501';
  end if;
  if p_desde is null or p_hasta is null or p_hasta < p_desde or p_hasta - p_desde > 731 then
    raise exception 'Elegí un período de hasta dos años' using errcode = '22023';
  end if;

  with t as (
    select tu.* from public.turnos tu where tu.veterinario_id = yo and tu.fecha between p_desde and p_hasta
  ),
  vigentes as (select * from t where estado <> 'cancelado'),
  atendidos as (select * from t where estado = 'completado'),
  primeras as (
    select mascota_id, min(fecha) as primera from public.turnos
     where veterinario_id = yo and estado = 'completado' group by mascota_id
  )
  select jsonb_build_object(
    'turnos', (select count(*) from t),
    'completados', (select count(*) from atendidos),
    'cancelados', (select count(*) from t where estado = 'cancelado'),
    'cancelados_por_dueno', (select count(*) from t where estado = 'cancelado' and cancelado_por = 'dueno'),
    'sin_cerrar', (select count(*) from t where estado = 'pendiente' and fecha < hoy),
    'proximos', (select count(*) from t where estado = 'pendiente' and fecha >= hoy),
    'pacientes', (select count(distinct mascota_id) from atendidos),
    'pacientes_nuevos', (select count(*) from primeras where primera between p_desde and p_hasta),
    'minutos_atendidos', (select coalesce(sum(coalesce(duracion_min, 30)), 0) from atendidos),
    'por_mes', coalesce((
      select jsonb_agg(jsonb_build_object(
               'mes', to_char(m, 'YYYY-MM'),
               'completados', (select count(*) from atendidos a where date_trunc('month', a.fecha) = m),
               'cancelados', (select count(*) from t c where c.estado = 'cancelado' and date_trunc('month', c.fecha) = m))
             order by m)
        from generate_series(date_trunc('month', p_desde::timestamp), date_trunc('month', p_hasta::timestamp), interval '1 month') m
    ), '[]'::jsonb),
    'servicios', coalesce((
      select jsonb_agg(jsonb_build_object('servicio', categoria, 'cantidad', n) order by n desc, categoria)
        from (select categoria, count(*) n from vigentes group by categoria order by n desc, categoria limit 8) s
    ), '[]'::jsonb),
    'por_dia', coalesce((
      select jsonb_agg(jsonb_build_object('dia', d, 'cantidad', (select count(*) from vigentes v where extract(isodow from v.fecha) = d)) order by d)
        from generate_series(1, 7) d
    ), '[]'::jsonb),
    'por_hora', coalesce((
      select jsonb_agg(jsonb_build_object('hora', h, 'cantidad', n) order by h)
        from (select extract(hour from hora)::int h, count(*) n from vigentes group by 1) x
    ), '[]'::jsonb),
    'ventas', (
      select jsonb_build_object('cantidad', count(*), 'total', coalesce(sum(total), 0))
        from public.ventas v
       where v.vendedor_id = yo and v.estado <> 'anulada'
         and (v.created_at at time zone 'America/Argentina/Buenos_Aires')::date between p_desde and p_hasta
    )
  ) into r;
  return r;
end
$$;
revoke all on function public.estadisticas_veterinario(date, date) from public, anon;
grant execute on function public.estadisticas_veterinario(date, date) to authenticated;
