-- Stock y ventas de la veterinaria (primera etapa: productos, precios, stock y venta en el mostrador).
--
-- Todo es de la veterinaria, no de cada persona. Permisos (private.permiso_en):
--  - 'ventas'  vender: titular, administración, recepción y veterinarios. Un veterinario ve solo sus ventas.
--  - 'stock'   ver el stock y cargar la mercadería que llega: titular, administración y recepción.
--  - 'precios' crear y editar productos y precios, ajustar el stock (roturas, vencidos, conteo) y anular ventas:
--              titular y administración; una recepcionista solo si el titular se lo habilita (gestiona_comercio).
--
-- Seguridad: nadie lee ni escribe las tablas directo; todo pasa por las funciones de abajo. El precio de costo solo
-- lo ve quien tiene 'precios'. El precio de venta lo pone la base (no el que manda la app). El stock solo cambia con
-- un movimiento registrado (quién, cuándo y por qué) y una venta sin stock suficiente se rechaza. Cada venta tiene un
-- número correlativo por veterinaria y un comprobante interno (no es una factura). Anular una venta devuelve el stock.

-- ---------- Permiso de precios para la recepción ----------
alter table public.clinica_miembros add column gestiona_comercio boolean not null default false;

create or replace function private.permiso_en(p_clinica uuid, p_permiso text)
returns boolean language sql stable security definer set search_path to '' as $$
  select private.cuenta_activa() and exists (
    select 1 from public.clinica_miembros m join public.clinicas c on c.id = m.clinica_id and c.activa and c.revision = 'aprobada'
    where m.clinica_id = p_clinica and m.cuenta_id = (select auth.uid()) and m.estado = 'activo'
      and (
        m.roles && case p_permiso
          when 'equipo' then array['titular', 'administrador']::public.rol_clinica[]
          when 'agenda' then array['titular', 'administrador', 'recepcion']::public.rol_clinica[]
          when 'ventas' then array['titular', 'administrador', 'recepcion', 'veterinario']::public.rol_clinica[]
          when 'stock' then array['titular', 'administrador', 'recepcion']::public.rol_clinica[]
          when 'precios' then array['titular', 'administrador']::public.rol_clinica[]
          else array[]::public.rol_clinica[] end
        or (p_permiso = 'precios' and m.gestiona_comercio and 'recepcion' = any (m.roles))
      )
  )
$$;

-- El titular o la administración le dan (o le sacan) a una recepcionista el permiso de precios y stock
create function public.cambiar_permiso_comercio(p_miembro uuid, p_valor boolean)
returns void language plpgsql security definer set search_path to '' as $$
declare
  m public.clinica_miembros%rowtype;
begin
  select * into m from public.clinica_miembros where id = p_miembro;
  if not found then
    raise exception 'Esa persona ya no está en el equipo' using errcode = 'P0001';
  end if;
  if not private.permiso_en(m.clinica_id, 'equipo') then
    raise exception 'Solo la titularidad o la administración dan este permiso' using errcode = '42501';
  end if;
  if not ('recepcion' = any (m.roles)) then
    raise exception 'Este permiso es para la recepción: la titularidad y la administración ya lo tienen' using errcode = 'P0001';
  end if;
  update public.clinica_miembros set gestiona_comercio = coalesce(p_valor, false) where id = p_miembro;
  insert into public.clinica_historial (clinica_id, cuenta_id, accion, detalle, actor)
  values (m.clinica_id, m.cuenta_id, 'roles',
          case when coalesce(p_valor, false) then 'Puede cambiar precios y ajustar stock' else 'Ya no cambia precios ni ajusta stock' end,
          (select auth.uid()));
end $$;
revoke all on function public.cambiar_permiso_comercio(uuid, boolean) from public, anon;
grant execute on function public.cambiar_permiso_comercio(uuid, boolean) to authenticated;

-- mis_clinicas y equipo_clinica dicen quién tiene ese permiso (cambia lo que devuelven: se vuelven a crear)
drop function public.mis_clinicas();
create function public.mis_clinicas()
returns table (id uuid, nombre text, direccion text, telefono text, miembro_id uuid, roles text[], estado text,
               invitado_por_nombre text, veterinarios integer, created_at timestamptz, revision text, motivo_revision text,
               logo_path text, director_nombre text, falta_habilitacion_comercial boolean, falta_habilitacion_sanitaria boolean,
               gestiona_comercio boolean)
language sql stable security definer set search_path to '' as $$
  select c.id, c.nombre, c.direccion, c.telefono, m.id, m.roles::text[], m.estado::text, ip.nombre,
         (select count(*)::integer from public.clinica_miembros v
           where v.clinica_id = c.id and v.estado = 'activo' and 'veterinario' = any (v.roles)),
         m.created_at, c.revision, c.motivo_revision, c.logo_path, c.director_nombre,
         c.habilitacion_comercial_path is null, c.habilitacion_sanitaria_path is null, m.gestiona_comercio
  from public.clinica_miembros m
  join public.clinicas c on c.id = m.clinica_id and c.activa
  left join public.profiles ip on ip.id = m.invitado_por
  where m.cuenta_id = (select auth.uid()) and private.cuenta_activa()
  order by m.estado, c.nombre
$$;
revoke all on function public.mis_clinicas() from public, anon;
grant execute on function public.mis_clinicas() to authenticated;

drop function public.equipo_clinica(uuid);
create function public.equipo_clinica(p_clinica uuid)
returns table (miembro_id uuid, cuenta_id uuid, nombre text, email text, telefono text, foto_path text, roles text[],
               estado text, es_yo boolean, gestiona_comercio boolean)
language sql stable security definer set search_path to '' as $$
  select m.id, p.id, p.nombre, p.email, p.telefono, p.foto_path, m.roles::text[], m.estado::text, p.id = (select auth.uid()),
         m.gestiona_comercio
  from public.clinica_miembros m join public.profiles p on p.id = m.cuenta_id
  where m.clinica_id = p_clinica and private.es_miembro(p_clinica)
  order by m.estado, (m.roles && array['titular']::public.rol_clinica[]) desc, p.nombre
$$;
revoke all on function public.equipo_clinica(uuid) from public, anon;
grant execute on function public.equipo_clinica(uuid) to authenticated;

-- ---------- Tablas ----------
create table public.productos (
  id uuid primary key default gen_random_uuid(),
  clinica_id uuid not null references public.clinicas (id) on delete cascade,
  nombre text not null check (length(trim(nombre)) between 2 and 120),
  categoria text not null default 'Otro'
    check (categoria in ('Alimento', 'Medicamento', 'Vacuna', 'Antiparasitario', 'Accesorio', 'Higiene', 'Otro')),
  codigo text check (codigo is null or length(trim(codigo)) between 1 and 60),
  unidad text not null default 'unidad' check (unidad in ('unidad', 'kg', 'litro')),
  precio numeric(12, 2) not null check (precio >= 0),
  costo numeric(12, 2) check (costo is null or costo >= 0),
  stock numeric(12, 3) not null default 0 check (stock >= 0),
  stock_minimo numeric(12, 3) not null default 0 check (stock_minimo >= 0),
  vencimiento date,
  activo boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  actualizado_por uuid references public.profiles (id) on delete set null
);
create unique index productos_nombre on public.productos (clinica_id, lower(nombre));
create unique index productos_codigo on public.productos (clinica_id, codigo) where codigo is not null;
create index productos_actualizado_por on public.productos (actualizado_por);

create table public.precios_historial (
  id uuid primary key default gen_random_uuid(),
  producto_id uuid not null references public.productos (id) on delete cascade,
  precio_anterior numeric(12, 2),
  precio_nuevo numeric(12, 2) not null,
  cuenta_id uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index precios_historial_producto on public.precios_historial (producto_id, created_at desc);
create index precios_historial_cuenta on public.precios_historial (cuenta_id);

create table public.ventas (
  id uuid primary key default gen_random_uuid(),
  clinica_id uuid not null references public.clinicas (id) on delete cascade,
  numero integer not null,
  vendedor_id uuid references public.profiles (id) on delete set null,
  cliente text check (cliente is null or length(cliente) <= 120),
  medio_pago text not null check (medio_pago in ('efectivo', 'debito', 'credito', 'transferencia', 'mercadopago', 'otro')),
  total numeric(12, 2) not null check (total >= 0),
  nota text check (nota is null or length(nota) <= 500),
  estado text not null default 'confirmada' check (estado in ('confirmada', 'anulada')),
  motivo_anulacion text,
  anulada_por uuid references public.profiles (id) on delete set null,
  anulada_at timestamptz,
  created_at timestamptz not null default now(),
  unique (clinica_id, numero)
);
create index ventas_clinica_fecha on public.ventas (clinica_id, created_at desc);
create index ventas_vendedor on public.ventas (vendedor_id);
create index ventas_anulada_por on public.ventas (anulada_por);

create table public.venta_items (
  id uuid primary key default gen_random_uuid(),
  venta_id uuid not null references public.ventas (id) on delete cascade,
  producto_id uuid references public.productos (id) on delete set null,
  descripcion text not null check (length(trim(descripcion)) between 2 and 120),
  cantidad numeric(12, 3) not null check (cantidad > 0),
  precio_unitario numeric(12, 2) not null check (precio_unitario >= 0),
  subtotal numeric(12, 2) not null check (subtotal >= 0)
);
create index venta_items_venta on public.venta_items (venta_id);
create index venta_items_producto on public.venta_items (producto_id);

create table public.movimientos_stock (
  id uuid primary key default gen_random_uuid(),
  producto_id uuid not null references public.productos (id) on delete cascade,
  clinica_id uuid not null references public.clinicas (id) on delete cascade,
  tipo text not null check (tipo in ('inicial', 'ingreso', 'venta', 'ajuste', 'anulacion')),
  cantidad numeric(12, 3) not null check (cantidad <> 0),
  stock_resultante numeric(12, 3) not null,
  motivo text check (motivo is null or length(motivo) <= 200),
  venta_id uuid references public.ventas (id) on delete set null,
  cuenta_id uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index movimientos_stock_producto on public.movimientos_stock (producto_id, created_at desc);
create index movimientos_stock_clinica on public.movimientos_stock (clinica_id);
create index movimientos_stock_venta on public.movimientos_stock (venta_id);
create index movimientos_stock_cuenta on public.movimientos_stock (cuenta_id);

-- Sin políticas: con RLS prendido y sin permisos, solo las funciones de abajo (security definer) las tocan
alter table public.productos enable row level security;
alter table public.precios_historial enable row level security;
alter table public.ventas enable row level security;
alter table public.venta_items enable row level security;
alter table public.movimientos_stock enable row level security;
revoke all on public.productos, public.precios_historial, public.ventas, public.venta_items, public.movimientos_stock
  from anon, authenticated;

-- Un producto vendido por unidad no acepta cantidades con decimales
create function private.cantidad_valida(p_unidad text, p_cantidad numeric) returns boolean
language sql immutable set search_path to '' as $$
  select p_cantidad > 0 and (p_unidad <> 'unidad' or p_cantidad = trunc(p_cantidad))
$$;

-- Avisa a quienes ven el stock que un producto llegó al mínimo (solo cuando lo cruza, no en cada venta)
create function private.avisar_stock_bajo(p_producto uuid, p_antes numeric) returns void
language plpgsql security definer set search_path to '' as $$
declare
  p public.productos%rowtype;
  v_cuenta uuid;
begin
  select * into p from public.productos where id = p_producto;
  if not found or p.stock_minimo <= 0 or p_antes <= p.stock_minimo or p.stock > p.stock_minimo then
    return;
  end if;
  for v_cuenta in
    select m.cuenta_id from public.clinica_miembros m
     where m.clinica_id = p.clinica_id and m.estado = 'activo'
       and m.roles && array['titular', 'administrador', 'recepcion']::public.rol_clinica[]
  loop
    perform private.notificar(v_cuenta, 'cuenta', 'Queda poco stock',
      p.nombre || ': quedan ' || trim(to_char(p.stock, 'FM999999990.###')) || '. Reponelo para no quedarte sin.');
  end loop;
end $$;

-- ---------- Lectura ----------
create function public.productos_de(p_clinica uuid)
returns table (id uuid, nombre text, categoria text, codigo text, unidad text, precio numeric, costo numeric, stock numeric,
               stock_minimo numeric, vencimiento date, activo boolean, updated_at timestamptz)
language plpgsql stable security definer set search_path to '' as $$
declare
  v_costo boolean := private.permiso_en(p_clinica, 'precios');
begin
  if not (private.permiso_en(p_clinica, 'ventas') or private.permiso_en(p_clinica, 'stock')) then
    raise exception 'No tenés acceso a los productos de esta veterinaria' using errcode = '42501';
  end if;
  return query
    select p.id, p.nombre, p.categoria, p.codigo, p.unidad, p.precio, case when v_costo then p.costo end, p.stock,
           p.stock_minimo, p.vencimiento, p.activo, p.updated_at
      from public.productos p
     where p.clinica_id = p_clinica
     order by p.activo desc, p.nombre;
end $$;
revoke all on function public.productos_de(uuid) from public, anon;
grant execute on function public.productos_de(uuid) to authenticated;

create function public.movimientos_de(p_producto uuid)
returns table (id uuid, tipo text, cantidad numeric, stock_resultante numeric, motivo text, venta_numero integer,
               quien text, created_at timestamptz)
language plpgsql stable security definer set search_path to '' as $$
declare
  v_clinica uuid;
begin
  select clinica_id into v_clinica from public.productos where productos.id = p_producto;
  if v_clinica is null or not private.permiso_en(v_clinica, 'stock') then
    raise exception 'No tenés acceso al stock de esta veterinaria' using errcode = '42501';
  end if;
  return query
    select m.id, m.tipo, m.cantidad, m.stock_resultante, m.motivo, v.numero, pr.nombre, m.created_at
      from public.movimientos_stock m
      left join public.ventas v on v.id = m.venta_id
      left join public.profiles pr on pr.id = m.cuenta_id
     where m.producto_id = p_producto
     order by m.created_at desc
     limit 100;
end $$;
revoke all on function public.movimientos_de(uuid) from public, anon;
grant execute on function public.movimientos_de(uuid) to authenticated;

-- Las ventas entre dos días (hora de Argentina). La recepción y la titularidad ven todas; un veterinario, las suyas.
create function public.ventas_de(p_clinica uuid, p_desde date, p_hasta date)
returns table (id uuid, numero integer, created_at timestamptz, vendedor text, es_mia boolean, cliente text, medio_pago text,
               total numeric, nota text, estado text, motivo_anulacion text, items jsonb)
language plpgsql stable security definer set search_path to '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_todas boolean := private.permiso_en(p_clinica, 'stock');
begin
  if not private.permiso_en(p_clinica, 'ventas') then
    raise exception 'No tenés acceso a las ventas de esta veterinaria' using errcode = '42501';
  end if;
  if p_hasta < p_desde or p_hasta - p_desde > 366 then
    raise exception 'Elegí un período de hasta un año' using errcode = 'P0001';
  end if;
  return query
    select v.id, v.numero, v.created_at, pr.nombre, v.vendedor_id = v_uid, v.cliente, v.medio_pago, v.total, v.nota,
           v.estado, v.motivo_anulacion,
           (select coalesce(jsonb_agg(jsonb_build_object(
                     'descripcion', i.descripcion, 'cantidad', i.cantidad, 'precio_unitario', i.precio_unitario,
                     'subtotal', i.subtotal, 'producto_id', i.producto_id) order by i.descripcion), '[]'::jsonb)
              from public.venta_items i where i.venta_id = v.id)
      from public.ventas v
      left join public.profiles pr on pr.id = v.vendedor_id
     where v.clinica_id = p_clinica
       and (v.created_at at time zone 'America/Argentina/Buenos_Aires')::date between p_desde and p_hasta
       and (v_todas or v.vendedor_id = v_uid)
     order by v.created_at desc;
end $$;
revoke all on function public.ventas_de(uuid, date, date) from public, anon;
grant execute on function public.ventas_de(uuid, date, date) to authenticated;

-- ---------- Productos ----------
-- Crea (p_id null) o edita un producto. El stock no se cambia acá: al crearlo se carga el inicial; después, con
-- ingresos, ajustes y ventas.
create function public.guardar_producto(
  p_clinica uuid, p_id uuid, p_nombre text, p_categoria text, p_codigo text, p_unidad text, p_precio numeric,
  p_costo numeric, p_stock_minimo numeric, p_vencimiento date, p_activo boolean, p_stock_inicial numeric default 0
) returns uuid language plpgsql security definer set search_path to '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_nombre text := regexp_replace(trim(coalesce(p_nombre, '')), '\s+', ' ', 'g');
  v_codigo text := nullif(trim(coalesce(p_codigo, '')), '');
  v_actual public.productos%rowtype;
  v_id uuid;
begin
  if not private.permiso_en(p_clinica, 'precios') then
    raise exception 'No tenés permiso para cambiar productos y precios' using errcode = '42501';
  end if;
  if length(v_nombre) < 2 or length(v_nombre) > 120 then
    raise exception 'Escribí el nombre del producto' using errcode = 'P0001';
  end if;
  if p_precio is null or p_precio < 0 or p_precio > 99999999 then
    raise exception 'Escribí un precio válido' using errcode = 'P0001';
  end if;
  if p_costo is not null and (p_costo < 0 or p_costo > 99999999) then
    raise exception 'El costo no es válido' using errcode = 'P0001';
  end if;
  if coalesce(p_stock_minimo, 0) < 0 then
    raise exception 'El stock mínimo no puede ser negativo' using errcode = 'P0001';
  end if;

  if p_id is null then
    if coalesce(p_stock_inicial, 0) < 0 or (coalesce(p_stock_inicial, 0) > 0 and not private.cantidad_valida(coalesce(p_unidad, 'unidad'), p_stock_inicial)) then
      raise exception 'El stock inicial no es válido' using errcode = 'P0001';
    end if;
    begin
      insert into public.productos (clinica_id, nombre, categoria, codigo, unidad, precio, costo, stock, stock_minimo,
                                    vencimiento, activo, actualizado_por)
      values (p_clinica, v_nombre, coalesce(p_categoria, 'Otro'), v_codigo, coalesce(p_unidad, 'unidad'), round(p_precio, 2),
              round(p_costo, 2), coalesce(p_stock_inicial, 0), coalesce(p_stock_minimo, 0), p_vencimiento,
              coalesce(p_activo, true), v_uid)
      returning id into v_id;
    exception when unique_violation then
      raise exception 'Ya hay un producto con ese nombre o ese código' using errcode = 'P0001';
    end;
    insert into public.precios_historial (producto_id, precio_anterior, precio_nuevo, cuenta_id)
    values (v_id, null, round(p_precio, 2), v_uid);
    if coalesce(p_stock_inicial, 0) > 0 then
      insert into public.movimientos_stock (producto_id, clinica_id, tipo, cantidad, stock_resultante, motivo, cuenta_id)
      values (v_id, p_clinica, 'inicial', p_stock_inicial, p_stock_inicial, 'Stock inicial', v_uid);
    end if;
    return v_id;
  end if;

  select * into v_actual from public.productos where id = p_id and clinica_id = p_clinica for update;
  if not found then
    raise exception 'El producto ya no existe' using errcode = 'P0001';
  end if;
  if coalesce(p_unidad, v_actual.unidad) = 'unidad' and v_actual.stock <> trunc(v_actual.stock) then
    raise exception 'El stock tiene decimales: ajustalo antes de pasarlo a unidades' using errcode = 'P0001';
  end if;
  begin
    update public.productos
       set nombre = v_nombre, categoria = coalesce(p_categoria, categoria), codigo = v_codigo,
           unidad = coalesce(p_unidad, unidad), precio = round(p_precio, 2), costo = round(p_costo, 2),
           stock_minimo = coalesce(p_stock_minimo, 0), vencimiento = p_vencimiento, activo = coalesce(p_activo, true),
           updated_at = now(), actualizado_por = v_uid
     where id = p_id;
  exception when unique_violation then
    raise exception 'Ya hay un producto con ese nombre o ese código' using errcode = 'P0001';
  end;
  if round(p_precio, 2) <> v_actual.precio then
    insert into public.precios_historial (producto_id, precio_anterior, precio_nuevo, cuenta_id)
    values (p_id, v_actual.precio, round(p_precio, 2), v_uid);
  end if;
  return p_id;
end $$;
revoke all on function public.guardar_producto(uuid, uuid, text, text, text, text, numeric, numeric, numeric, date, boolean, numeric) from public, anon;
grant execute on function public.guardar_producto(uuid, uuid, text, text, text, text, numeric, numeric, numeric, date, boolean, numeric) to authenticated;

-- ---------- Stock ----------
-- Llegó mercadería: suma stock. Si se indica el vencimiento del lote, queda el más próximo.
create function public.registrar_ingreso(p_producto uuid, p_cantidad numeric, p_motivo text, p_vencimiento date default null)
returns numeric language plpgsql security definer set search_path to '' as $$
declare
  p public.productos%rowtype;
  v_nuevo numeric;
begin
  select * into p from public.productos where id = p_producto for update;
  if not found or not private.permiso_en(p.clinica_id, 'stock') then
    raise exception 'No tenés acceso al stock de esta veterinaria' using errcode = '42501';
  end if;
  if not private.cantidad_valida(p.unidad, p_cantidad) or p_cantidad > 999999 then
    raise exception 'Escribí una cantidad válida%', case when p.unidad = 'unidad' then ' (en unidades enteras)' else '' end
      using errcode = 'P0001';
  end if;
  v_nuevo := p.stock + p_cantidad;
  update public.productos
     set stock = v_nuevo, updated_at = now(), actualizado_por = (select auth.uid()),
         vencimiento = case
           when p_vencimiento is null then vencimiento
           when p.stock <= 0 or vencimiento is null then p_vencimiento
           else least(vencimiento, p_vencimiento) end
   where id = p_producto;
  insert into public.movimientos_stock (producto_id, clinica_id, tipo, cantidad, stock_resultante, motivo, cuenta_id)
  values (p_producto, p.clinica_id, 'ingreso', p_cantidad, v_nuevo,
          left(coalesce(nullif(trim(coalesce(p_motivo, '')), ''), 'Ingreso de mercadería'), 200), (select auth.uid()));
  return v_nuevo;
end $$;
revoke all on function public.registrar_ingreso(uuid, numeric, text, date) from public, anon;
grant execute on function public.registrar_ingreso(uuid, numeric, text, date) to authenticated;

-- Corrige el stock a lo que hay de verdad (rotura, vencido, conteo). El motivo es obligatorio.
create function public.ajustar_stock(p_producto uuid, p_stock_nuevo numeric, p_motivo text)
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
end $$;
revoke all on function public.ajustar_stock(uuid, numeric, text) from public, anon;
grant execute on function public.ajustar_stock(uuid, numeric, text) to authenticated;

-- ---------- Ventas ----------
-- p_items: [{"producto_id": "...", "cantidad": 2}] para productos (el precio lo pone la base) o
-- [{"descripcion": "Consulta", "precio": 15000, "cantidad": 1}] para otro concepto que no está en el stock.
create function public.registrar_venta(p_clinica uuid, p_items jsonb, p_medio_pago text, p_cliente text, p_nota text)
returns table (id uuid, numero integer, total numeric)
language plpgsql security definer set search_path to '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_venta uuid;
  v_numero integer;
  v_total numeric(12, 2) := 0;
  v_item jsonb;
  v_cantidad numeric;
  v_precio numeric;
  v_desc text;
  p public.productos%rowtype;
  v_antes numeric;
  v_avisar uuid[] := '{}';
  v_antes_de numeric[] := '{}';
  i integer;
begin
  if not private.permiso_en(p_clinica, 'ventas') then
    raise exception 'No tenés permiso para vender en esta veterinaria' using errcode = '42501';
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Agregá al menos un producto' using errcode = 'P0001';
  end if;
  if jsonb_array_length(p_items) > 100 then
    raise exception 'Una venta puede tener hasta 100 renglones' using errcode = 'P0001';
  end if;
  if p_medio_pago is null or p_medio_pago not in ('efectivo', 'debito', 'credito', 'transferencia', 'mercadopago', 'otro') then
    raise exception 'Elegí el medio de pago' using errcode = 'P0001';
  end if;

  -- Una venta a la vez por veterinaria: así el número es correlativo y sin repetir
  perform 1 from public.clinicas where clinicas.id = p_clinica for update;
  select coalesce(max(v.numero), 0) + 1 into v_numero from public.ventas v where v.clinica_id = p_clinica;

  insert into public.ventas (clinica_id, numero, vendedor_id, cliente, medio_pago, total, nota)
  values (p_clinica, v_numero, v_uid, left(nullif(trim(coalesce(p_cliente, '')), ''), 120), p_medio_pago, 0,
          left(nullif(trim(coalesce(p_nota, '')), ''), 500))
  returning ventas.id into v_venta;

  for v_item in select * from jsonb_array_elements(p_items) loop
    begin
      v_cantidad := (v_item ->> 'cantidad')::numeric;
    exception when others then
      raise exception 'Hay una cantidad que no es válida' using errcode = 'P0001';
    end;
    if v_item ? 'producto_id' and nullif(v_item ->> 'producto_id', '') is not null then
      select * into p from public.productos
       where productos.id = (v_item ->> 'producto_id')::uuid and productos.clinica_id = p_clinica for update;
      if not found then
        raise exception 'Uno de los productos ya no existe' using errcode = 'P0001';
      end if;
      if not p.activo then
        raise exception '% está dado de baja: no se puede vender', p.nombre using errcode = 'P0001';
      end if;
      if v_cantidad is null or not private.cantidad_valida(p.unidad, v_cantidad) then
        raise exception 'La cantidad de % no es válida%', p.nombre,
          case when p.unidad = 'unidad' then ' (en unidades enteras)' else '' end using errcode = 'P0001';
      end if;
      if p.stock < v_cantidad then
        raise exception 'No hay stock suficiente de % (quedan %)', p.nombre, trim(to_char(p.stock, 'FM999999990.###'))
          using errcode = 'P0001';
      end if;
      v_antes := p.stock;
      update public.productos set stock = stock - v_cantidad, updated_at = now() where productos.id = p.id;
      insert into public.movimientos_stock (producto_id, clinica_id, tipo, cantidad, stock_resultante, venta_id, cuenta_id)
      values (p.id, p_clinica, 'venta', -v_cantidad, v_antes - v_cantidad, v_venta, v_uid);
      insert into public.venta_items (venta_id, producto_id, descripcion, cantidad, precio_unitario, subtotal)
      values (v_venta, p.id, p.nombre, v_cantidad, p.precio, round(p.precio * v_cantidad, 2));
      v_total := v_total + round(p.precio * v_cantidad, 2);
      v_avisar := v_avisar || p.id;
      v_antes_de := v_antes_de || v_antes;
    else
      v_desc := regexp_replace(trim(coalesce(v_item ->> 'descripcion', '')), '\s+', ' ', 'g');
      begin
        v_precio := (v_item ->> 'precio')::numeric;
      exception when others then
        raise exception 'Hay un precio que no es válido' using errcode = 'P0001';
      end;
      if length(v_desc) < 2 or length(v_desc) > 120 then
        raise exception 'Escribí qué se cobra en cada renglón' using errcode = 'P0001';
      end if;
      if v_precio is null or v_precio < 0 or v_precio > 99999999 then
        raise exception 'El precio de % no es válido', v_desc using errcode = 'P0001';
      end if;
      if v_cantidad is null or v_cantidad <= 0 or v_cantidad > 9999 then
        raise exception 'La cantidad de % no es válida', v_desc using errcode = 'P0001';
      end if;
      insert into public.venta_items (venta_id, producto_id, descripcion, cantidad, precio_unitario, subtotal)
      values (v_venta, null, v_desc, v_cantidad, round(v_precio, 2), round(v_precio * v_cantidad, 2));
      v_total := v_total + round(v_precio * v_cantidad, 2);
    end if;
  end loop;

  update public.ventas set total = v_total where ventas.id = v_venta;
  for i in 1 .. coalesce(array_length(v_avisar, 1), 0) loop
    perform private.avisar_stock_bajo(v_avisar[i], v_antes_de[i]);
  end loop;
  return query select v_venta, v_numero, v_total;
end $$;
revoke all on function public.registrar_venta(uuid, jsonb, text, text, text) from public, anon;
grant execute on function public.registrar_venta(uuid, jsonb, text, text, text) to authenticated;

-- Anula una venta (se cobró mal, se devolvió el producto): devuelve el stock y queda registrado con el motivo
create function public.anular_venta(p_venta uuid, p_motivo text)
returns void language plpgsql security definer set search_path to '' as $$
declare
  v public.ventas%rowtype;
  v_motivo text := trim(coalesce(p_motivo, ''));
  it record;
  v_nuevo numeric;
begin
  select * into v from public.ventas where id = p_venta for update;
  if not found or not private.permiso_en(v.clinica_id, 'precios') then
    raise exception 'No tenés permiso para anular ventas' using errcode = '42501';
  end if;
  if v.estado = 'anulada' then
    raise exception 'Esa venta ya está anulada' using errcode = 'P0001';
  end if;
  if length(v_motivo) < 3 then
    raise exception 'Escribí el motivo de la anulación' using errcode = 'P0001';
  end if;
  for it in select i.producto_id, sum(i.cantidad) as cantidad from public.venta_items i
             where i.venta_id = p_venta and i.producto_id is not null group by i.producto_id loop
    update public.productos set stock = stock + it.cantidad, updated_at = now()
     where id = it.producto_id returning stock into v_nuevo;
    if found then
      insert into public.movimientos_stock (producto_id, clinica_id, tipo, cantidad, stock_resultante, motivo, venta_id, cuenta_id)
      values (it.producto_id, v.clinica_id, 'anulacion', it.cantidad, v_nuevo, left('Anulación: ' || v_motivo, 200), p_venta,
              (select auth.uid()));
    end if;
  end loop;
  update public.ventas
     set estado = 'anulada', motivo_anulacion = left(v_motivo, 200), anulada_por = (select auth.uid()), anulada_at = now()
   where id = p_venta;
end $$;
revoke all on function public.anular_venta(uuid, text) from public, anon;
grant execute on function public.anular_venta(uuid, text) to authenticated;
