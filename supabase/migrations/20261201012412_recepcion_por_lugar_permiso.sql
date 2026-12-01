-- La función de la regla de turnos de la recepción la usan las políticas de la tabla: el rol autenticado la tiene que poder ejecutar.
grant execute on function private.recep_maneja_turno(uuid, uuid) to authenticated;
