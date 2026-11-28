-- Stock y ventas (corrección): el aviso de "Queda poco stock" también sale cuando un ajuste (una rotura, algo vencido)
-- deja el producto por debajo del mínimo, no solo al vender. Lo encontró la prueba stock_y_ventas_prueba.sql.
create or replace function public.ajustar_stock(p_producto uuid, p_stock_nuevo numeric, p_motivo text)
returns void language plpgsql security definer set search_path to '' as $$
declare
  p public.productos%rowtype;
  v_motivo text := trim(coalesce(p_motivo, ''));
begin
  select * into p from public.productos where id = p_producto for update;
  if not found or not private.permiso_en(p.clinica_id, 'precios') then
    raise exception 'No tenés permiso para ajustar el stock' using errcode = '42501';
  end if;
  if p_stock_nuevo is null or p_stock_nuevo < 0 or p_stock_nuevo > 999999
     or (p.unidad = 'unidad' and p_stock_nuevo <> trunc(p_stock_nuevo)) then
    raise exception 'Escribí una cantidad válida' using errcode = 'P0001';
  end if;
  if length(v_motivo) < 3 then
    raise exception 'Escribí el motivo del ajuste' using errcode = 'P0001';
  end if;
  if p_stock_nuevo = p.stock then
    return;
  end if;
  update public.productos set stock = p_stock_nuevo, updated_at = now(), actualizado_por = (select auth.uid())
   where id = p_producto;
  insert into public.movimientos_stock (producto_id, clinica_id, tipo, cantidad, stock_resultante, motivo, cuenta_id)
  values (p_producto, p.clinica_id, 'ajuste', p_stock_nuevo - p.stock, p_stock_nuevo, left(v_motivo, 200), (select auth.uid()));
  -- Si el ajuste lo deja por debajo del mínimo (una rotura, algo vencido), también se avisa
  perform private.avisar_stock_bajo(p_producto, p.stock);
end $$;
