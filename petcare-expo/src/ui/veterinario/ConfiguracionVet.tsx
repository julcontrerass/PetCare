/*
 * Configuración del veterinario: la pantalla común más qué avisos quiere recibir. Ruta `/vet/configuracion`.
 */
import { useState } from "react";
import { PerfilVetRepo } from "../../data/repositorio/perfilVetRepo";
import { Avisos } from "../common/Avisos";
import { ConfiguracionPantalla, FilaConfiguracion } from "../common/ConfiguracionPantalla";
import { useDatos } from "../common/useDatos";
import { useSesionRequerida } from "../common/useSesionRequerida";
import { DialogoMultiple } from "./DialogosPerfilVet";
import { cerrarPantalla } from "./estadoVet";
import { NavVet } from "./navegacionVet";

export const CLAVES_AVISOS = ["solicitudes", "turnos", "cancelaciones"];
export const ETIQUETAS_AVISOS = ["Nuevas solicitudes de acceso", "Recordatorios de turnos", "Cancelaciones de turnos"];

export default function ConfiguracionVet() {
  useSesionRequerida();
  useDatos();
  const [avisos, setAvisos] = useState(false);
  const activos = CLAVES_AVISOS.filter((c) => PerfilVetRepo.preferencia(c)).length;
  return (
    <>
      <ConfiguracionPantalla
        alVolver={cerrarPantalla} alCerrarSesion={() => NavVet.cerrarSesion()}
        notificaciones={
          <FilaConfiguracion
            icono="notificacion" titulo="Avisos" detalle={`${activos} de ${CLAVES_AVISOS.length} activados`} alTocar={() => setAvisos(true)}
          />
        }
      />
      {avisos ? (
        <DialogoMultiple
          titulo="Notificaciones" opciones={ETIQUETAS_AVISOS} marcadas={CLAVES_AVISOS.map((c) => PerfilVetRepo.preferencia(c))}
          alCerrar={() => setAvisos(false)}
          alGuardar={(m) => {
            CLAVES_AVISOS.forEach((c, i) => { PerfilVetRepo.preferencias[c] = m[i]; });
            PerfilVetRepo.guardarPreferencias();
            Avisos.mostrar("Preferencias guardadas");
          }}
        />
      ) : null}
    </>
  );
}
