-- Ventas y stock (segunda etapa): foto de cada producto, salidas de stock con motivo y el resumen para el panel.
--  - Foto: va al bucket `fotos` en la carpeta de quien la sube (como el logo de la veterinaria); la cambia quien
--    tiene permiso de precios.
--  - Salida: baja el stock por rotura, vencimiento, uso interno, etc. (con motivo). Pide permiso de precios, como el
--    ajuste por conteo; la entrada de mercadería la puede cargar la recepción.
--  - productos_de devuelve también la foto y cuánto se vendió en los últimos 30 días.
--  - resumen_comercio: lo que muestra el panel (ventas de hoy, ayer, la semana día por día y el mes, por medio de pago,
--    lo más vendido y el valor del stock). Lo ven quienes ven el stock; el valor a costo, solo con permiso de precios.

alter table public.productos add column foto_path text check (foto_path is null or length(foto_path) <= 300);

create function public.cambiar_foto_producto(p_producto uuid, p_path text)
returns void language plpgsql security definer set search_path to '' as $$
declare
  p public.productos%rowtype;
begin
  select * into p from public.productos where id = p_producto for update;
  if not found or not private.permiso_en(p.clinica_id, 'precios') then
    raise exception 'No tenés permiso para cambiar los productos' using errcode = '42501';
  end if;
  if p_path is not null and not starts_with(p_path, (select auth.uid())::text || '/') then
    raise exception 'La foto tiene que estar en tu carpeta' using errcode = '42501';
  end if;
  update public.productos set foto_path = p_path, updated_at = now(), actualizado_por = (select auth.uid()) where id = p_producto;
end $$;
revoke all on function public.cambiar_foto_producto(uuid, text) from public, anon;
grant execute on function public.cambiar_foto_producto(uuid, text) to authenticated;

-- Baja de stock (rotura, vencido, uso interno, regalo...). El motivo es obligatorio.
create function public.registrar_salida(p_producto uuid, p_cantidad numeric, p_motivo text)
returns numeric language plpgsql security definer set search_path to '' as $$
declare
  p public.productos%rowtype;
  v_motivo text := trim(coalesce(p_motivo, ''));
  v_nuevo numeric;
begin
  select * into p from public.productos where id = p_producto for update;
  if not found or not private.permiso_en(p.clinica_id, 'precios') then
    raise exception 'No tenés permiso para bajar el stock' using errcode = '42501';
  end if;
  if not private.cantidad_valida(p.unidad, p_cantidad) then
    raise exception 'Escribí una cantidad válida%', case when p.unidad = 'unidad' then ' (en unidades enteras)' else '' end
      using errcode = 'P0001';
  end if;
  if p_cantidad > p.stock then
    raise exception 'No podés sacar más de lo que hay (hay %)', trim(to_char(p.stock, 'FM999999990.###')) using errcode = 'P0001';
  end if;
  if length(v_motivo) < 3 then
    raise exception 'Escribí el motivo (rotura, vencido, uso interno...)' using errcode = 'P0001';
  end if;
  v_nuevo := p.stock - p_cantidad;
  update public.productos set stock = v_nuevo, updated_at = now(), actualizado_por = (select auth.uid()) where id = p_producto;
  insert into public.movimientos_stock (producto_id, clinica_id, tipo, cantidad, stock_resultante, motivo, cuenta_id)
  values (p_producto, p.clinica_id, 'ajuste', -p_cantidad, v_nuevo, left(v_motivo, 200), (select auth.uid()));
  perform private.avisar_stock_bajo(p_producto, p.stock);
  return v_nuevo;
end $$;
revoke all on function public.registrar_salida(uuid, numeric, text) from public, anon;
grant execute on function public.registrar_salida(uuid, numeric, text) to authenticated;

-- productos_de: con la foto y lo vendido en 30 días (cambia lo que devuelve: se vuelve a crear)
drop function public.productos_de(uuid);
create function public.productos_de(p_clinica uuid)
returns table (id uuid, nombre text, categoria text, codigo text, unidad text, precio numeric, costo numeric, stock numeric,
               stock_minimo numeric, vencimiento date, activo boolean, updated_at timestamptz, foto_path text, vendidos_30d numeric)
language plpgsql stable security definer set search_path to '' as $$
declare
  v_costo boolean := private.permiso_en(p_clinica, 'precios');
begin
  if not (private.permiso_en(p_clinica, 'ventas') or private.permiso_en(p_clinica, 'stock')) then
    raise exception 'No tenés acceso a los productos de esta veterinaria' using errcode = '42501';
  end if;
  return query
    select p.id, p.nombre, p.categoria, p.codigo, p.unidad, p.precio, case when v_costo then p.costo end, p.stock,
           p.stock_minimo, p.vencimiento, p.activo, p.updated_at, p.foto_path,
           coalesce((select sum(i.cantidad) from public.venta_items i join public.ventas v on v.id = i.venta_id
                      where i.producto_id = p.id and v.estado = 'confirmada' and v.created_at >= now() - interval '30 days'), 0)
      from public.productos p
     where p.clinica_id = p_clinica
     order by p.activo desc, p.nombre;
end $$;
revoke all on function public.productos_de(uuid) from public, anon;
grant execute on function public.productos_de(uuid) to authenticated;

-- El panel de ventas y stock (hora de Argentina)
create function public.resumen_comercio(p_clinica uuid)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare
  v_hoy date := (now() at time zone 'America/Argentina/Buenos_Aires')::date;
  v_mes date := date_trunc('month', (now() at time zone 'America/Argentina/Buenos_Aires'))::date;
  v_costo boolean := private.permiso_en(p_clinica, 'precios');
  v jsonb;
begin
  if not private.permiso_en(p_clinica, 'stock') then
    raise exception 'No tenés acceso al resumen de esta veterinaria' using errcode = '42501';
  end if;
  with ventas as (
    select vt.*, (vt.created_at at time zone 'America/Argentina/Buenos_Aires')::date as dia
      from public.ventas vt
     where vt.clinica_id = p_clinica and vt.estado = 'confirmada'
       and vt.created_at >= (least(v_mes, v_hoy - 6) - 1)::timestamp at time zone 'America/Argentina/Buenos_Aires'
  )
  select jsonb_build_object(
    'hoy', (select jsonb_build_object('total', coalesce(sum(total), 0), 'cantidad', count(*)) from ventas where dia = v_hoy),
    'ayer', (select jsonb_build_object('total', coalesce(sum(total), 0), 'cantidad', count(*)) from ventas where dia = v_hoy - 1),
    'mes', (select jsonb_build_object('total', coalesce(sum(total), 0), 'cantidad', count(*)) from ventas where dia >= v_mes),
    'semana', (select jsonb_agg(jsonb_build_object('fecha', d::date,
                 'total', coalesce((select sum(total) from ventas where dia = d::date), 0),
                 'cantidad', (select count(*) from ventas where dia = d::date)) order by d)
                 from generate_series(v_hoy - 6, v_hoy, interval '1 day') d),
    'por_medio', (select coalesce(jsonb_object_agg(medio_pago, t), '{}'::jsonb)
                    from (select medio_pago, sum(total) t from ventas where dia >= v_mes group by medio_pago) x),
    'mas_vendidos', (select coalesce(jsonb_agg(jsonb_build_object('nombre', nombre, 'cantidad', cantidad, 'total', total) order by total desc), '[]'::jsonb)
                       from (select i.descripcion as nombre, sum(i.cantidad) cantidad, sum(i.subtotal) total
                               from public.venta_items i join public.ventas vt on vt.id = i.venta_id
                              where vt.clinica_id = p_clinica and vt.estado = 'confirmada' and vt.created_at >= now() - interval '30 days'
                              group by i.descripcion order by sum(i.subtotal) desc limit 5) x),
    'stock', (select jsonb_build_object(
                'productos', count(*) filter (where activo),
                'valor_venta', coalesce(sum(stock * precio) filter (where activo), 0),
                'valor_costo', case when v_costo then coalesce(sum(stock * costo) filter (where activo and costo is not null), 0) end)
                from public.productos where clinica_id = p_clinica)
  ) into v;
  return v;
end $$;
revoke all on function public.resumen_comercio(uuid) from public, anon;
grant execute on function public.resumen_comercio(uuid) to authenticated;
