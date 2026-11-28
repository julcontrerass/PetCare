-- Pruebas de stock_y_ventas: permisos por rol, precio que pone la base, stock, número correlativo y anulación.
-- Crea dentro de la transacción una veterinaria aprobada con un titular (T), una recepcionista (R), un veterinario del
-- equipo (V, la cuenta de prueba) y un dueño ajeno (D). Todo se deshace al final (el error con el resultado).
create temp table res (n serial, prueba text, ok boolean);
grant all on res to authenticated;
grant usage on sequence res_n_seq to authenticated;
create temp table ids (clave text primary key, id uuid);
insert into ids values
  ('T', 'd1000000-0000-4000-8000-0000000000e1'), ('R', 'd1000000-0000-4000-8000-0000000000e2'),
  ('V', 'd1000000-0000-4000-8000-000000000001'), ('D', 'd1000000-0000-4000-8000-000000000003'),
  ('C', 'c1000000-0000-4000-8000-0000000000e1');
grant select on ids to authenticated;
create or replace function pg_temp.id(p text) returns uuid language sql stable as $$ select id from ids where clave = p $$;
create or replace function pg_temp.como(p text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', pg_temp.id(p), 'role', 'authenticated')::text, false)
$$;
grant execute on function pg_temp.id(text), pg_temp.como(text) to authenticated;
insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data) values
  (pg_temp.id('T'), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'prueba.t@ejemplo.invalid', '{"nombre":"Titular Prueba"}'),
  (pg_temp.id('R'), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'prueba.r@ejemplo.invalid', '{"nombre":"Recepción Prueba"}');
insert into public.clinicas (id, nombre, creada_por, revision) values (pg_temp.id('C'), 'Veterinaria de Prueba', pg_temp.id('T'), 'aprobada');
insert into public.clinica_miembros (clinica_id, cuenta_id, roles, estado) values
  (pg_temp.id('C'), pg_temp.id('T'), array['titular']::public.rol_clinica[], 'activo'),
  (pg_temp.id('C'), pg_temp.id('R'), array['recepcion']::public.rol_clinica[], 'activo'),
  (pg_temp.id('C'), pg_temp.id('V'), array['veterinario']::public.rol_clinica[], 'activo');
create temp table prod (id uuid);
grant all on prod to authenticated;

-- Las tablas no se leen directo
select pg_temp.como('T'); set role authenticated;
do $$ begin
  perform 1 from public.productos;
  insert into res (prueba, ok) values ('las tablas NO se leen directo', false);
exception when others then insert into res (prueba, ok) values ('las tablas NO se leen directo', true); end $$;

-- El titular carga un producto con stock inicial
insert into prod select public.guardar_producto(pg_temp.id('C'), null, 'Pipeta antipulgas', 'Antiparasitario', '779', 'unidad', 8500, 5000, 2, null, true, 5);
do $$ begin
  perform public.guardar_producto(pg_temp.id('C'), null, 'pipeta ANTIPULGAS', 'Antiparasitario', null, 'unidad', 100, null, 0, null, true, 0);
  insert into res (prueba, ok) values ('nombre repetido NO', false);
exception when others then insert into res (prueba, ok) values ('nombre repetido NO', sqlerrm like '%Ya hay un producto%'); end $$;
insert into res (prueba, ok) values
  ('el titular ve el costo', (select costo = 5000 from public.productos_de(pg_temp.id('C')) limit 1));

-- La recepción sin permiso: vende y carga mercadería, pero no ve el costo, no edita ni ajusta
reset role; select pg_temp.como('R'); set role authenticated;
insert into res (prueba, ok) values
  ('la recepción NO ve el costo', (select costo is null from public.productos_de(pg_temp.id('C')) limit 1));
do $$ begin
  perform public.guardar_producto(pg_temp.id('C'), (select id from prod), 'Pipeta antipulgas', 'Antiparasitario', '779', 'unidad', 1, null, 2, null, true, 0);
  insert into res (prueba, ok) values ('la recepción sin permiso NO cambia precios', false);
exception when others then insert into res (prueba, ok) values ('la recepción sin permiso NO cambia precios', true); end $$;
do $$ begin
  perform public.ajustar_stock((select id from prod), 100, 'Conteo');
  insert into res (prueba, ok) values ('la recepción sin permiso NO ajusta', false);
exception when others then insert into res (prueba, ok) values ('la recepción sin permiso NO ajusta', true); end $$;
select public.registrar_ingreso((select id from prod), 3, 'Remito 123', null);
insert into res (prueba, ok) values ('la recepción carga mercadería', (select stock = 8 from public.productos_de(pg_temp.id('C')) limit 1));

-- Vende: el precio lo pone la base aunque la app mande otro; el número es correlativo
create temp table v1 as select * from public.registrar_venta(pg_temp.id('C'),
  jsonb_build_array(jsonb_build_object('producto_id', (select id from prod), 'cantidad', 2, 'precio', 1),
                    jsonb_build_object('descripcion', 'Consulta', 'precio', 15000, 'cantidad', 1)), 'debito', 'Ana', null);
insert into res (prueba, ok) values
  ('el precio lo pone la base', (select total = 32000 from v1)),
  ('primera venta N° 1', (select numero = 1 from v1)),
  ('baja el stock', (select stock = 6 from public.productos_de(pg_temp.id('C')) limit 1));
do $$ begin
  perform public.registrar_venta(pg_temp.id('C'), jsonb_build_array(jsonb_build_object('producto_id', (select id from prod), 'cantidad', 50)), 'efectivo', null, null);
  insert into res (prueba, ok) values ('sin stock suficiente NO', false);
exception when others then insert into res (prueba, ok) values ('sin stock suficiente NO', sqlerrm like '%No hay stock suficiente%'); end $$;
do $$ begin
  perform public.registrar_venta(pg_temp.id('C'), jsonb_build_array(jsonb_build_object('producto_id', (select id from prod), 'cantidad', 1.5)), 'efectivo', null, null);
  insert into res (prueba, ok) values ('media unidad NO', false);
exception when others then insert into res (prueba, ok) values ('media unidad NO', true); end $$;
do $$ begin
  perform public.anular_venta((select id from v1), 'Se cobró mal');
  insert into res (prueba, ok) values ('la recepción sin permiso NO anula', false);
exception when others then insert into res (prueba, ok) values ('la recepción sin permiso NO anula', true); end $$;

-- El veterinario vende y ve solo sus ventas; no ve el stock
reset role; select pg_temp.como('V'); set role authenticated;
select * from public.registrar_venta(pg_temp.id('C'), jsonb_build_array(jsonb_build_object('producto_id', (select id from prod), 'cantidad', 1)), 'efectivo', null, null);
insert into res (prueba, ok) values
  ('el veterinario ve solo sus ventas', (select count(*) = 1 and bool_and(es_mia) from public.ventas_de(pg_temp.id('C'), current_date - 1, current_date + 1)));
do $$ begin
  perform public.registrar_ingreso((select id from prod), 1, null, null);
  insert into res (prueba, ok) values ('el veterinario NO carga stock', false);
exception when others then insert into res (prueba, ok) values ('el veterinario NO carga stock', true); end $$;

-- Un dueño ajeno no ve nada
reset role; select pg_temp.como('D'); set role authenticated;
do $$ begin
  perform public.productos_de(pg_temp.id('C'));
  insert into res (prueba, ok) values ('un ajeno NO ve los productos', false);
exception when others then insert into res (prueba, ok) values ('un ajeno NO ve los productos', true); end $$;

-- El titular le da el permiso a la recepción; con eso anula y el stock vuelve
reset role; select pg_temp.como('T'); set role authenticated;
select public.cambiar_permiso_comercio((select m.id from public.clinica_miembros m where m.cuenta_id = pg_temp.id('R') and m.clinica_id = pg_temp.id('C')), true);
reset role; select pg_temp.como('R'); set role authenticated;
select public.anular_venta((select id from v1), 'Se cobró mal');
insert into res (prueba, ok) values
  ('con permiso, la recepción anula y el stock vuelve', (select stock = 7 from public.productos_de(pg_temp.id('C')) limit 1)),
  ('la venta queda anulada', (select estado = 'anulada' from public.ventas_de(pg_temp.id('C'), current_date - 1, current_date + 1) where numero = 1));
select public.ajustar_stock((select id from prod), 1, 'Se rompieron');
reset role;
insert into res (prueba, ok) values
  ('el ajuste queda registrado con motivo', exists (select 1 from public.movimientos_stock where producto_id = (select id from prod) and tipo = 'ajuste' and cantidad = -6 and motivo = 'Se rompieron')),
  ('al bajar del mínimo avisa', exists (select 1 from public.notificaciones where usuario_id = pg_temp.id('T') and titulo = 'Queda poco stock'));

do $$ declare v text; begin
  select 'RESULTADO: ' || count(*) filter (where ok) || ' de ' || count(*) || ' bien'
    || coalesce(' | FALLARON: ' || string_agg(prueba, '; ') filter (where ok is not true), '') into v from res;
  raise exception '%', v;
end $$;
