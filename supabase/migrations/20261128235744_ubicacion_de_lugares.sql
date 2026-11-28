-- Ubicación en el mapa de cada lugar de atención, para mostrarle al dueño lo más cercano al sacar un turno.
-- La marca el veterinario confirmando un pin (la dirección se busca en Google desde la función ubicar-direccion).
-- Las dos van juntas o ninguna. Si cambia la dirección y no se manda una ubicación nueva, la vieja se borra: un pin
-- que ya no corresponde a la dirección ordenaría mal. La ubicación del dueño no se guarda en ningún lado.
alter table public.sedes
  add column latitud double precision,
  add column longitud double precision,
  add constraint sedes_ubicacion check (
    (latitud is null) = (longitud is null)
    and (latitud is null or (latitud between -90 and 90 and longitud between -180 and 180))
  );

create function private.sedes_ubicacion_vigente()
returns trigger
language plpgsql
set search_path to ''
as $$
begin
  if new.direccion is distinct from old.direccion
     and new.latitud is not distinct from old.latitud
     and new.longitud is not distinct from old.longitud then
    new.latitud := null;
    new.longitud := null;
  end if;
  return new;
end
$$;

create trigger sedes_ubicacion_vigente
  before update of direccion, latitud, longitud on public.sedes
  for each row execute function private.sedes_ubicacion_vigente();
