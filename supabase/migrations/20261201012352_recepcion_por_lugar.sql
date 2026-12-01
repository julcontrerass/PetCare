-- La recepción (y la titularidad y la administración) de una veterinaria maneja solo los turnos que se dan en los
-- lugares de esa veterinaria, no todos los de sus veterinarios: un veterinario que además atiende en su consultorio o
-- en otra veterinaria tiene esos turnos fuera de su vista. Un turno sin lugar es del consultorio propio del
-- veterinario (el que se le arma al darse de alta): lo maneja la recepción de ese consultorio.
-- Además, cada lugar de atención pertenece a una veterinaria donde el veterinario está (o a ninguna).

create function private.recep_maneja_turno(p_vet uuid, p_sede uuid)
returns boolean
language sql stable security definer set search_path to '' as $$
  select private.es_recepcion_de(p_vet) and case
    when p_sede is not null then exists (
      select 1 from public.sedes s
       where s.id = p_sede and s.clinica_id is not null and private.permiso_en(s.clinica_id, 'agenda'))
    else exists (
      select 1 from public.clinica_miembros t
       where t.cuenta_id = p_vet and t.estado = 'activo' and 'titular' = any (t.roles)
         and private.permiso_en(t.clinica_id, 'agenda'))
  end
$$;
revoke all on function private.recep_maneja_turno(uuid, uuid) from public, anon;

drop policy turnos_select on public.turnos;
create policy turnos_select on public.turnos for select to authenticated using (
  veterinario_id = (select auth.uid()) or private.es_dueno_de(mascota_id) or private.recep_maneja_turno(veterinario_id, sede_id));

drop policy turnos_update on public.turnos;
create policy turnos_update on public.turnos for update to authenticated
  using (veterinario_id = (select auth.uid()) or private.es_dueno_de(mascota_id) or private.recep_maneja_turno(veterinario_id, sede_id))
  with check (veterinario_id = (select auth.uid()) or private.es_dueno_de(mascota_id) or private.recep_maneja_turno(veterinario_id, sede_id));

drop policy turnos_insert on public.turnos;
create policy turnos_insert on public.turnos for insert to authenticated with check (
  creado_por = (select auth.uid()) and (
    private.es_dueno_de(mascota_id)
    or (veterinario_id = (select auth.uid()) and private.vet_tiene_acceso(mascota_id))
    or (private.recep_maneja_turno(veterinario_id, sede_id) and private.vet_tiene_acceso_de(veterinario_id, mascota_id))));

-- Qué agendas maneja la cuenta: además de la veterinaria y el veterinario, en qué lugares de él (los de esa
-- veterinaria) y si los turnos sin lugar son suyos (es el consultorio propio del veterinario).
drop function public.agendas_que_manejo();
create function public.agendas_que_manejo()
returns table (clinica_id uuid, clinica_nombre text, veterinario_id uuid, sedes uuid[], consultorio_propio boolean)
language sql stable security definer set search_path to '' as $$
  select distinct c.id, c.nombre, v.cuenta_id,
         coalesce((select array_agg(s.id order by s.created_at) from public.sedes s
                    where s.veterinario_id = v.cuenta_id and s.clinica_id = c.id and s.activa), '{}'),
         'titular' = any (v.roles)
  from public.clinica_miembros yo
  join public.clinicas c on c.id = yo.clinica_id and c.activa and c.revision = 'aprobada'
  join public.clinica_miembros v on v.clinica_id = yo.clinica_id
  where yo.cuenta_id = (select auth.uid()) and yo.estado = 'activo'
    and yo.roles && array['titular', 'administrador', 'recepcion']::public.rol_clinica[]
    and v.estado = 'activo' and 'veterinario' = any (v.roles) and v.cuenta_id <> (select auth.uid())
    and private.es_vet_activo(v.cuenta_id) and private.cuenta_activa()
$$;
revoke all on function public.agendas_que_manejo() from public, anon;
grant execute on function public.agendas_que_manejo() to authenticated;

-- Un lugar solo puede ser de una veterinaria donde el veterinario atiende.
create function private.sede_de_su_veterinaria()
returns trigger
language plpgsql set search_path to '' as $$
begin
  if new.clinica_id is not null and not exists (
    select 1 from public.clinica_miembros m
     where m.clinica_id = new.clinica_id and m.cuenta_id = new.veterinario_id and m.estado = 'activo'
       and 'veterinario' = any (m.roles)) then
    raise exception 'Ese lugar tiene que ser de una veterinaria donde atendés' using errcode = '42501';
  end if;
  return new;
end
$$;
create trigger sedes_de_su_veterinaria
  before insert or update of clinica_id on public.sedes
  for each row execute function private.sede_de_su_veterinaria();
