-- Compartir la historia clínica con un enlace o un QR que vence (24 horas, 7 días o 30 días), para que otro veterinario
-- (una urgencia, un viaje) la vea sin tener cuenta. El dueño guarda una copia de la historia tal como la ve él en ese
-- momento (lo mismo que va en el PDF): el enlace muestra esa copia y nada más de la base. Se puede cortar cuando
-- quiera. El enlace es una clave al azar de 256 bits; se cuenta cuántas veces se abrió.
create table public.historias_compartidas (
  id uuid primary key default gen_random_uuid(),
  token text not null unique,
  mascota_id uuid not null references public.mascotas(id) on delete cascade,
  creado_por uuid not null references public.profiles(id) on delete cascade,
  contenido jsonb not null check (pg_column_size(contenido) <= 300000),
  vence_at timestamptz not null,
  revocada_at timestamptz,
  vistas integer not null default 0,
  ultima_vista_at timestamptz,
  created_at timestamptz not null default now()
);
create index historias_compartidas_mascota on public.historias_compartidas (mascota_id, created_at desc);
alter table public.historias_compartidas enable row level security;
revoke all on public.historias_compartidas from anon, authenticated;

create function public.compartir_historia(p_mascota uuid, p_contenido jsonb, p_horas integer)
returns table (id uuid, token text, vence_at timestamptz)
language plpgsql security definer set search_path to '' as $$
begin
  if not private.es_dueno_de(p_mascota) then
    raise exception 'Solo el dueño comparte la historia' using errcode = '42501';
  end if;
  if p_horas not in (24, 168, 720) then
    raise exception 'Elegí 24 horas, 7 días o 30 días' using errcode = '22023';
  end if;
  if jsonb_typeof(p_contenido) <> 'object' then
    raise exception 'Historia inválida' using errcode = '22023';
  end if;
  if (select count(*) from public.historias_compartidas h
       where h.mascota_id = p_mascota and h.revocada_at is null and h.vence_at > now()) >= 10 then
    raise exception 'Ya hay 10 enlaces activos: cortá alguno antes de crear otro' using errcode = '54000';
  end if;
  return query
  insert into public.historias_compartidas (token, mascota_id, creado_por, contenido, vence_at)
  values (replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''),
          p_mascota, (select auth.uid()), p_contenido, now() + make_interval(hours => p_horas))
  returning historias_compartidas.id, historias_compartidas.token, historias_compartidas.vence_at;
end
$$;

-- Los enlaces activos de una mascota, para verlos y cortarlos.
create function public.historias_compartidas_de(p_mascota uuid)
returns table (id uuid, token text, vence_at timestamptz, vistas integer, created_at timestamptz)
language plpgsql stable security definer set search_path to '' as $$
begin
  if not private.es_dueno_de(p_mascota) then
    raise exception 'Solo el dueño ve los enlaces' using errcode = '42501';
  end if;
  return query
  select h.id, h.token, h.vence_at, h.vistas, h.created_at from public.historias_compartidas h
   where h.mascota_id = p_mascota and h.revocada_at is null and h.vence_at > now()
   order by h.created_at desc;
end
$$;

create function public.revocar_historia_compartida(p_id uuid)
returns void
language plpgsql security definer set search_path to '' as $$
begin
  update public.historias_compartidas h set revocada_at = now()
   where h.id = p_id and h.revocada_at is null and private.es_dueno_de(h.mascota_id);
  if not found then raise exception 'No existe ese enlace' using errcode = 'P0002'; end if;
end
$$;

-- Lo que ve quien abre el enlace (sin cuenta): la copia de la historia, mientras no venza ni se corte.
create function public.ver_historia_compartida(p_token text)
returns jsonb
language plpgsql security definer set search_path to '' as $$
declare
  h public.historias_compartidas;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then return null; end if;
  update public.historias_compartidas x set vistas = x.vistas + 1, ultima_vista_at = now()
   where x.token = p_token and x.revocada_at is null and x.vence_at > now()
   returning * into h;
  if not found then return null; end if;
  return jsonb_build_object('contenido', h.contenido, 'vence_at', h.vence_at, 'creada_at', h.created_at);
end
$$;

revoke all on function public.compartir_historia(uuid, jsonb, integer) from public, anon;
revoke all on function public.historias_compartidas_de(uuid) from public, anon;
revoke all on function public.revocar_historia_compartida(uuid) from public, anon;
revoke all on function public.ver_historia_compartida(text) from public;
grant execute on function public.compartir_historia(uuid, jsonb, integer) to authenticated;
grant execute on function public.historias_compartidas_de(uuid) to authenticated;
grant execute on function public.revocar_historia_compartida(uuid) to authenticated;
grant execute on function public.ver_historia_compartida(text) to anon, authenticated;
