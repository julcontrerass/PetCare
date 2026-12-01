/*
 * Configuración del dueño: la pantalla común más sus recordatorios (en la app y por correo). Ruta `/dueno/configuracion`.
 */
import { useState } from "react";
import { DuenoRepo } from "../../data/repositorio/duenoRepo";
import { Avisos } from "../common/Avisos";
import { ConfiguracionPantalla, FilaConfiguracion } from "../common/ConfiguracionPantalla";
import { useDatos } from "../common/useDatos";
import { useSesionRequerida } from "../common/useSesionRequerida";
import { DialogoMultiple } from "../veterinario/DialogosPerfilVet";
import { NavDueno } from "./navegacionDueno";

export default function ConfiguracionDueno() {
  useSesionRequerida();
  useDatos();
  const [recordatorios, setRecordatorios] = useState(false);
  const enLaApp = DuenoRepo.recordatorio("recordatorios");
  const porCorreo = DuenoRepo.recordatorio("recordatorios_correo");
  return (
    <>
      <ConfiguracionPantalla
        alVolver={() => NavDueno.irAPerfil()} alCerrarSesion={() => NavDueno.cerrarSesion()}
        notificaciones={
          <FilaConfiguracion
            icono="notificacion" titulo="Recordatorios"
            detalle={[enLaApp ? "En la app" : null, porCorreo ? "por correo" : null].filter(Boolean).join(" y ") || "Apagados"}
            alTocar={() => setRecordatorios(true)}
          />
        }
      />
      {recordatorios ? (
        <DialogoMultiple
          titulo="Recordatorios de turnos y vacunas"
          opciones={["Avisos en la app", "Por correo (el día antes del turno y una semana antes de cada dosis)"]}
          marcadas={[enLaApp, porCorreo]}
          alCerrar={() => setRecordatorios(false)}
          alGuardar={([app, correo]) => {
            DuenoRepo.guardarRecordatorios(app, correo);
            Avisos.mostrar("Preferencias guardadas");
          }}
        />
      ) : null}
    </>
  );
}
