-- Pruebas de ventas_y_stock_panel: foto del producto, salidas de stock, lo vendido en 30 días y el resumen del panel.
-- Crea dentro de la transacción una veterinaria aprobada con un titular (T), una recepcionista (R) y un veterinario
-- del equipo (V, la cuenta de prueba). Todo se deshace al final (el error con el resultado).
create temp table res (n serial, prueba text, ok boolean);
grant all on res to authenticated;
grant usage on sequence res_n_seq to authenticated;
create temp table ids (clave text primary key, id uuid);
insert into ids values
  ('T', 'd1000000-0000-4000-8000-0000000000e1'), ('R', 'd1000000-0000-4000-8000-0000000000e2'),
  ('V', 'd1000000-0000-4000-8000-000000000001'), ('C', 'c1000000-0000-4000-8000-0000000000e1');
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

select pg_temp.como('T'); set role authenticated;
insert into prod select public.guardar_producto(pg_temp.id('C'), null, 'Pipeta', 'Antiparasitario', '779', 'unidad', 8500, 5000, 2, null, true, 10);
select public.cambiar_foto_producto((select id from prod), pg_temp.id('T')::text || '/foto.jpg');
do $$ begin
  perform public.cambiar_foto_producto((select id from prod), 'otra-cuenta/foto.jpg');
  insert into res (prueba, ok) values ('foto de otra carpeta NO', false);
exception when others then insert into res (prueba, ok) values ('foto de otra carpeta NO', true); end $$;
select * from public.registrar_venta(pg_temp.id('C'), jsonb_build_array(jsonb_build_object('producto_id', (select id from prod), 'cantidad', 3)), 'debito', null, null);
select public.registrar_salida((select id from prod), 2, 'Rotura');
do $$ begin
  perform public.registrar_salida((select id from prod), 50, 'Rotura');
  insert into res (prueba, ok) values ('sacar más de lo que hay NO', false);
exception when others then insert into res (prueba, ok) values ('sacar más de lo que hay NO', sqlerrm like '%más de lo que hay%'); end $$;
do $$ begin
  perform public.registrar_salida((select id from prod), 1, '');
  insert into res (prueba, ok) values ('salida sin motivo NO', false);
exception when others then insert into res (prueba, ok) values ('salida sin motivo NO', true); end $$;
insert into res (prueba, ok) values
  ('la salida baja el stock', (select stock = 5 from public.productos_de(pg_temp.id('C')) limit 1)),
  ('trae la foto', (select foto_path like '%/foto.jpg' from public.productos_de(pg_temp.id('C')) limit 1)),
  ('trae lo vendido en 30 días', (select vendidos_30d = 3 from public.productos_de(pg_temp.id('C')) limit 1)),
  ('resumen: vendido hoy', (select (public.resumen_comercio(pg_temp.id('C')) -> 'hoy' ->> 'total')::numeric = 25500)),
  ('resumen: 7 días', (select jsonb_array_length(public.resumen_comercio(pg_temp.id('C')) -> 'semana') = 7)),
  ('resumen: lo más vendido', (select public.resumen_comercio(pg_temp.id('C')) -> 'mas_vendidos' -> 0 ->> 'nombre' = 'Pipeta')),
  ('resumen: por medio de pago', (select (public.resumen_comercio(pg_temp.id('C')) -> 'por_medio' ->> 'debito')::numeric = 25500)),
  ('el titular ve el valor a costo', (select (public.resumen_comercio(pg_temp.id('C')) -> 'stock' ->> 'valor_costo')::numeric = 25000));

reset role; select pg_temp.como('R'); set role authenticated;
insert into res (prueba, ok) values
  ('la recepción ve el resumen sin el costo', (select public.resumen_comercio(pg_temp.id('C')) -> 'stock' -> 'valor_costo' = 'null'::jsonb));
do $$ begin
  perform public.registrar_salida((select id from prod), 1, 'Rotura');
  insert into res (prueba, ok) values ('la recepción sin permiso NO resta', false);
exception when others then insert into res (prueba, ok) values ('la recepción sin permiso NO resta', true); end $$;
do $$ begin
  perform public.cambiar_foto_producto((select id from prod), null);
  insert into res (prueba, ok) values ('la recepción sin permiso NO cambia la foto', false);
exception when others then insert into res (prueba, ok) values ('la recepción sin permiso NO cambia la foto', true); end $$;

reset role; select pg_temp.como('V'); set role authenticated;
do $$ begin
  perform public.resumen_comercio(pg_temp.id('C'));
  insert into res (prueba, ok) values ('el veterinario NO ve el panel', false);
exception when others then insert into res (prueba, ok) values ('el veterinario NO ve el panel', true); end $$;
reset role;

do $$ declare v text; begin
  select 'RESULTADO: ' || count(*) filter (where ok) || ' de ' || count(*) || ' bien'
    || coalesce(' | FALLARON: ' || string_agg(prueba, '; ') filter (where ok is not true), '') into v from res;
  raise exception '%', v;
end $$;
