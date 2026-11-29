-- Internación y guardería. El veterinario con acceso vigente a la mascota la ingresa (internación o guardería, con el
-- motivo y las indicaciones), va cargando controles (temperatura, frecuencias, si comió, cómo está, medicación dada y
-- una nota) y le da el alta. El dueño y los coadministradores lo siguen desde la app y reciben un aviso en cada paso.
-- Una mascota tiene una sola internación abierta a la vez. Las tablas no se tocan directo: solo por estas funciones.
create table public.internaciones (
  id uuid primary key default gen_random_uuid(),
  mascota_id uuid not null references public.mascotas(id) on delete cascade,
  veterinario_id uuid not null references public.profiles(id),
  sede_id uuid references public.sedes(id) on delete set null,
  tipo text not null check (tipo in ('internacion', 'guarderia')),
  motivo text not null check (length(trim(motivo)) between 3 and 300),
  indicaciones text check (indicaciones is null or length(indicaciones) <= 2000),
  ingreso_at timestamptz not null default now(),
  alta_prevista date,
  alta_at timestamptz,
  nota_alta text check (nota_alta is null or length(nota_alta) <= 1000),
  created_at timestamptz not null default now()
);
create unique index internaciones_una_abierta on public.internaciones (mascota_id) where alta_at is null;
create index internaciones_vet on public.internaciones (veterinario_id) where alta_at is null;

create table public.internacion_controles (
  id uuid primary key default gen_random_uuid(),
  internacion_id uuid not null references public.internaciones(id) on delete cascade,
  registrado_por uuid not null references public.profiles(id),
  registrado_at timestamptz not null default now(),
  temperatura numeric(4, 1) check (temperatura is null or temperatura between 30 and 45),
  frecuencia_cardiaca smallint check (frecuencia_cardiaca is null or frecuencia_cardiaca between 10 and 400),
  frecuencia_respiratoria smallint check (frecuencia_respiratoria is null or frecuencia_respiratoria between 2 and 200),
  comio text check (comio is null or comio in ('si', 'poco', 'no')),
  estado_general text not null check (estado_general in ('mejor', 'estable', 'peor', 'critico')),
  medicacion text check (medicacion is null or length(medicacion) <= 500),
  nota text check (nota is null or length(nota) <= 1000)
);
create index internacion_controles_de on public.internacion_controles (internacion_id, registrado_at desc);

alter table public.internaciones enable row level security;
alter table public.internacion_controles enable row level security;
revoke all on public.internaciones, public.internacion_controles from anon, authenticated;

-- Avisa a los dueños de la mascota.
create function private.avisar_duenos_internacion(p_mascota uuid, p_titulo text, p_mensaje text)
returns void
language sql security definer set search_path to '' as $$
  insert into public.notificaciones (usuario_id, tipo, titulo, mensaje)
  select d, 'mascota', p_titulo, p_mensaje from private.duenos_de(p_mascota) d
$$;
revoke all on function private.avisar_duenos_internacion(uuid, text, text) from public, anon, authenticated;

create function public.internar(
  p_mascota uuid, p_tipo text, p_motivo text, p_indicaciones text, p_alta_prevista date, p_sede uuid
) returns uuid
language plpgsql security definer set search_path to '' as $$
declare
  nueva uuid;
  nombre text;
begin
  if not private.vet_tiene_acceso(p_mascota) then
    raise exception 'Necesitás acceso a la ficha de la mascota' using errcode = '42501';
  end if;
  if p_sede is not null and not exists (
    select 1 from public.sedes s where s.id = p_sede and s.veterinario_id = (select auth.uid())) then
    raise exception 'Ese lugar no es tuyo' using errcode = '42501';
  end if;
  if exists (select 1 from public.internaciones i where i.mascota_id = p_mascota and i.alta_at is null) then
    raise exception 'La mascota ya está internada o en guardería' using errcode = '23505';
  end if;
  insert into public.internaciones (mascota_id, veterinario_id, sede_id, tipo, motivo, indicaciones, alta_prevista)
  values (p_mascota, (select auth.uid()), p_sede, p_tipo, trim(p_motivo), nullif(trim(p_indicaciones), ''), p_alta_prevista)
  returning id into nueva;
  select m.nombre into nombre from public.mascotas m where m.id = p_mascota;
  perform private.avisar_duenos_internacion(p_mascota,
    case when p_tipo = 'guarderia' then nombre || ' quedó en guardería' else nombre || ' quedó internado/a' end,
    trim(p_motivo) || '. Vas a ver cada control en su ficha.');
  return nueva;
end
$$;

create function public.registrar_control_internacion(
  p_internacion uuid, p_temperatura numeric, p_fc smallint, p_fr smallint, p_comio text, p_estado text,
  p_medicacion text, p_nota text
) returns void
language plpgsql security definer set search_path to '' as $$
declare
  i record;
begin
  select it.*, m.nombre as mascota into i
    from public.internaciones it join public.mascotas m on m.id = it.mascota_id
   where it.id = p_internacion and it.alta_at is null;
  if not found then raise exception 'La internación ya terminó o no existe' using errcode = 'P0002'; end if;
  if not private.vet_tiene_acceso(i.mascota_id) then
    raise exception 'Necesitás acceso a la ficha de la mascota' using errcode = '42501';
  end if;
  insert into public.internacion_controles (internacion_id, registrado_por, temperatura, frecuencia_cardiaca,
    frecuencia_respiratoria, comio, estado_general, medicacion, nota)
  values (p_internacion, (select auth.uid()), p_temperatura, p_fc, p_fr, p_comio, p_estado,
    nullif(trim(p_medicacion), ''), nullif(trim(p_nota), ''));
  perform private.avisar_duenos_internacion(i.mascota_id, 'Novedades de ' || i.mascota,
    case p_estado when 'mejor' then 'Está mejor.' when 'estable' then 'Está estable.' when 'peor' then 'Está peor.' else 'Está en estado crítico.' end
    || coalesce(' ' || nullif(trim(p_nota), ''), ''));
end
$$;

create function public.dar_alta_internacion(p_internacion uuid, p_nota text)
returns void
language plpgsql security definer set search_path to '' as $$
declare
  i record;
begin
  select it.*, m.nombre as mascota into i
    from public.internaciones it join public.mascotas m on m.id = it.mascota_id
   where it.id = p_internacion and it.alta_at is null;
  if not found then raise exception 'La internación ya terminó o no existe' using errcode = 'P0002'; end if;
  if not private.vet_tiene_acceso(i.mascota_id) then
    raise exception 'Necesitás acceso a la ficha de la mascota' using errcode = '42501';
  end if;
  update public.internaciones set alta_at = now(), nota_alta = nullif(trim(p_nota), '') where id = p_internacion;
  perform private.avisar_duenos_internacion(i.mascota_id,
    case when i.tipo = 'guarderia' then i.mascota || ' está listo/a para volver a casa' else i.mascota || ' recibió el alta' end,
    coalesce(nullif(trim(p_nota), ''), 'Coordiná con la veterinaria para retirarlo/a.'));
end
$$;

-- Una internación con sus controles, como json (lo que ven el veterinario y el dueño).
create function private.internacion_json(p_id uuid)
returns jsonb
language sql stable security definer set search_path to '' as $$
  select jsonb_build_object(
    'id', i.id, 'mascota_id', i.mascota_id, 'mascota', m.nombre, 'tipo_mascota', m.tipo, 'foto_path', m.foto_path,
    'veterinario_id', i.veterinario_id, 'veterinario', v.nombre, 'lugar', s.nombre,
    'tipo', i.tipo, 'motivo', i.motivo, 'indicaciones', i.indicaciones,
    'ingreso_at', i.ingreso_at, 'alta_prevista', i.alta_prevista, 'alta_at', i.alta_at, 'nota_alta', i.nota_alta,
    'controles', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', c.id, 'registrado_at', c.registrado_at, 'registrado_por', rp.nombre,
               'temperatura', c.temperatura, 'frecuencia_cardiaca', c.frecuencia_cardiaca,
               'frecuencia_respiratoria', c.frecuencia_respiratoria, 'comio', c.comio, 'estado_general', c.estado_general,
               'medicacion', c.medicacion, 'nota', c.nota) order by c.registrado_at desc)
        from public.internacion_controles c left join public.profiles rp on rp.id = c.registrado_por
       where c.internacion_id = i.id), '[]'::jsonb))
    from public.internaciones i
    join public.mascotas m on m.id = i.mascota_id
    left join public.profiles v on v.id = i.veterinario_id
    left join public.sedes s on s.id = i.sede_id
   where i.id = p_id
$$;
revoke all on function private.internacion_json(uuid) from public, anon, authenticated;

-- Las abiertas que ve el veterinario: las de las mascotas a las que tiene acceso.
create function public.internaciones_abiertas()
returns jsonb
language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_agg(private.internacion_json(i.id) order by i.ingreso_at desc), '[]'::jsonb)
    from public.internaciones i
   where i.alta_at is null and private.vet_tiene_acceso(i.mascota_id)
$$;

-- Las de una mascota (abierta y anteriores): para su dueño o un veterinario con acceso.
create function public.internaciones_de_mascota(p_mascota uuid)
returns jsonb
language plpgsql stable security definer set search_path to '' as $$
begin
  if not (private.es_dueno_de(p_mascota) or private.vet_tiene_acceso(p_mascota)) then
    raise exception 'No podés ver esta mascota' using errcode = '42501';
  end if;
  return (select coalesce(jsonb_agg(private.internacion_json(i.id) order by i.ingreso_at desc), '[]'::jsonb)
            from public.internaciones i where i.mascota_id = p_mascota);
end
$$;

revoke all on function public.internar(uuid, text, text, text, date, uuid) from public, anon;
revoke all on function public.registrar_control_internacion(uuid, numeric, smallint, smallint, text, text, text, text) from public, anon;
revoke all on function public.dar_alta_internacion(uuid, text) from public, anon;
revoke all on function public.internaciones_abiertas() from public, anon;
revoke all on function public.internaciones_de_mascota(uuid) from public, anon;
grant execute on function public.internar(uuid, text, text, text, date, uuid) to authenticated;
grant execute on function public.registrar_control_internacion(uuid, numeric, smallint, smallint, text, text, text, text) to authenticated;
grant execute on function public.dar_alta_internacion(uuid, text) to authenticated;
grant execute on function public.internaciones_abiertas() to authenticated;
grant execute on function public.internaciones_de_mascota(uuid) to authenticated;
