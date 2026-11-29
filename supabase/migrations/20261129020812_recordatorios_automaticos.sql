-- Recordatorios automáticos al dueño, desde el servidor (funcionan aunque la app no esté abierta):
--   * turno: el día antes (aviso en la app y correo) y dos horas antes (aviso en la app);
--   * vacuna o desparasitación: una semana antes y el mismo día (aviso en la app; la de la semana también por correo).
-- Los manda una tarea cada 15 minutos. Cada recordatorio sale una sola vez (recordatorios_enviados). No se avisa de un
-- turno sacado hace menos de una hora (el dueño lo acaba de ver), ni de una dosis que ya se aplicó, ni de mascotas
-- dadas de baja. Llegan al dueño y a los coadministradores. El dueño los apaga desde su perfil:
--   preferencias.recordatorios = false (en la app) y preferencias.recordatorios_correo = false (por correo).
-- Horario de Argentina. El teléfono además programa los suyos (sin conexión), así que estos avisos tienen tipo
-- "recordatorio": la app los muestra en la lista pero no repite la notificación del sistema.
alter type public.tipo_notificacion add value if not exists 'recordatorio';

alter table public.correos_cola
  add column asunto text,
  add column cuerpo text,
  drop constraint correos_cola_tipo_check,
  add constraint correos_cola_tipo_check
    check (tipo in ('aprobada', 'rechazada', 'suspendida', 'reactivada', 'revision', 'recordatorio')),
  add constraint correos_cola_recordatorio check (tipo <> 'recordatorio' or (asunto is not null and cuerpo is not null));

create table private.recordatorios_enviados (
  clave text primary key,
  enviado_at timestamptz not null default now()
);

-- Quiénes reciben los avisos de una mascota: el dueño y los coadministradores activos, con cuenta activa.
create function private.destinatarios_mascota(p_mascota uuid)
returns table (usuario_id uuid, nombre text, email text, preferencias jsonb)
language sql stable security definer set search_path to '' as $$
  select p.id, p.nombre, p.email, coalesce(p.preferencias, '{}'::jsonb)
    from public.profiles p
   where p.estado = 'activo'
     and (p.id = (select m.dueno_id from public.mascotas m where m.id = p_mascota)
          or p.id in (select c.usuario_id from public.coduenos_mascota c where c.mascota_id = p_mascota and c.estado = 'activo'))
$$;

-- Manda un recordatorio a los destinatarios de la mascota, una sola vez por clave.
create function private.recordar(p_clave text, p_mascota uuid, p_titulo text, p_mensaje text, p_correo boolean)
returns void
language plpgsql security definer set search_path to '' as $$
declare d record;
begin
  insert into private.recordatorios_enviados (clave) values (p_clave) on conflict do nothing;
  if not found then return; end if;
  for d in select * from private.destinatarios_mascota(p_mascota) loop
    if coalesce(d.preferencias->>'recordatorios', 'true') <> 'false' then
      insert into public.notificaciones (usuario_id, tipo, titulo, mensaje)
      values (d.usuario_id, 'recordatorio', p_titulo, p_mensaje);
    end if;
    if p_correo and d.email is not null and coalesce(d.preferencias->>'recordatorios_correo', 'true') <> 'false' then
      insert into public.correos_cola (destinatario, tipo, nombre, asunto, cuerpo)
      values (d.email, 'recordatorio', split_part(coalesce(d.nombre, ''), ' ', 1), 'PetCare: ' || p_titulo, p_mensaje);
    end if;
  end loop;
end
$$;

create function private.enviar_recordatorios()
returns void
language plpgsql security definer set search_path to '' as $$
declare
  ahora timestamp := now() at time zone 'America/Argentina/Buenos_Aires';
  hoy date := ahora::date;
  t record;
  r record;
  detalle text;
begin
  -- Turnos pendientes de las próximas 24 horas
  for t in
    select tu.id, tu.mascota_id, tu.fecha, tu.hora, tu.categoria, (tu.fecha + tu.hora) as inicio,
           m.nombre as mascota, v.nombre as veterinario, s.nombre as lugar, s.direccion
      from public.turnos tu
      join public.mascotas m on m.id = tu.mascota_id and m.activa and m.estado = 'activa'
      left join public.profiles v on v.id = tu.veterinario_id
      left join public.sedes s on s.id = tu.sede_id
     where tu.estado = 'pendiente'
       and tu.fecha between hoy and hoy + 1
       and (tu.fecha + tu.hora) > ahora
       and (tu.fecha + tu.hora) <= ahora + interval '24 hours'
       and tu.created_at < now() - interval '1 hour'
  loop
    detalle := t.mascota || ': ' || t.categoria
      || coalesce(' con ' || nullif(trim(t.veterinario), ''), '')
      || coalesce(' en ' || nullif(trim(t.lugar), ''), '')
      || coalesce(' (' || nullif(trim(t.direccion), '') || ')', '');
    if t.inicio > ahora + interval '3 hours' then
      perform private.recordar('turno-dia:' || t.id, t.mascota_id, 'Mañana tenés un turno',
        detalle || ', ' || case when t.fecha = hoy then 'hoy' else 'mañana' end || ' a las ' || to_char(t.hora, 'HH24:MI') || ' hs.', true);
    end if;
    if t.inicio <= ahora + interval '2 hours' then
      perform private.recordar('turno-horas:' || t.id, t.mascota_id, 'Tu turno es en 2 horas',
        detalle || ', hoy a las ' || to_char(t.hora, 'HH24:MI') || ' hs.', false);
    end if;
  end loop;

  -- Vacunas y desparasitaciones: desde las 9, una semana antes y el día que toca (si no se aplicó una dosis después)
  if extract(hour from ahora) >= 9 then
    for r in
      select rs.id, rs.mascota_id, rs.tipo, rs.titulo, rs.proxima_dosis, m.nombre as mascota
        from public.registros_salud rs
        join public.mascotas m on m.id = rs.mascota_id and m.activa and m.estado = 'activa'
       where rs.tipo in ('vacuna', 'desparasitacion')
         and rs.proxima_dosis in (hoy, hoy + 7)
         and not exists (
           select 1 from public.registros_salud otra
            where otra.mascota_id = rs.mascota_id and otra.tipo = rs.tipo and otra.id <> rs.id
              and lower(trim(otra.titulo)) = lower(trim(rs.titulo)) and otra.fecha > rs.fecha)
    loop
      if r.proxima_dosis = hoy then
        perform private.recordar('dosis-hoy:' || r.id, r.mascota_id,
          case when r.tipo = 'vacuna' then 'Hoy le toca la vacuna' else 'Hoy le toca la desparasitación' end,
          r.mascota || ': ' || r.titulo || '. Sacá un turno o, si ya la aplicaste, cargala en la libreta.', false);
      else
        perform private.recordar('dosis-semana:' || r.id, r.mascota_id,
          case when r.tipo = 'vacuna' then 'En una semana le toca la vacuna' else 'En una semana le toca la desparasitación' end,
          r.mascota || ': ' || r.titulo || ', el ' || to_char(r.proxima_dosis, 'DD/MM') || '. Podés sacar el turno desde la app.', true);
      end if;
    end loop;
  end if;
end
$$;

revoke all on function private.destinatarios_mascota(uuid) from public, anon, authenticated;
revoke all on function private.recordar(text, uuid, text, text, boolean) from public, anon, authenticated;
revoke all on function private.enviar_recordatorios() from public, anon, authenticated;

select cron.schedule('recordatorios-a-duenos', '*/15 * * * *', $$ select private.enviar_recordatorios() $$);
