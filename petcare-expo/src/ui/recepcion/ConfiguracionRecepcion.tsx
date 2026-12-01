/*
 * Configuración de la recepción (y de la titularidad o administración de la veterinaria): la pantalla común.
 * Ruta `/recepcion/configuracion`.
 */
import { router } from "expo-router";
import { ConfiguracionPantalla } from "../common/ConfiguracionPantalla";
import { useSesionRequerida } from "../common/useSesionRequerida";
import { NavRecepcion } from "./navegacionRecepcion";

export default function ConfiguracionRecepcion() {
  useSesionRequerida();
  return (
    <ConfiguracionPantalla
      alVolver={() => (router.canGoBack() ? router.back() : NavRecepcion.irAPerfil())}
      alCerrarSesion={() => NavRecepcion.cerrarSesion()}
    />
  );
}
