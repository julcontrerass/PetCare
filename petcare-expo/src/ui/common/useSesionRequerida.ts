import { useEffect } from "react";
import { Platform } from "react-native";
import { router, usePathname } from "expo-router";
import { Sesion } from "../../data/sesion";
import { EstadoAuth } from "../auth/estadoAuth";

/**
 * Port de `BaseActivity.volverSiNoHaySesion`: si no hay sesión activa (por ejemplo se recargó la página o el
 * sistema mató la app y los datos en memoria ya no están) vuelve al ingreso con `router.replace("/auth")`. Antes se
 * anota la pantalla donde estaba: el ingreso retoma la sesión guardada y vuelve ahí.
 * Las pantallas del panel lo llaman al empezar. Devuelve true si hay sesión (si no, la pantalla no debe dibujar datos).
 */
export function useSesionRequerida(): boolean {
  const activa = Sesion.activa;
  const ruta = usePathname();
  useEffect(() => {
    if (activa) return;
    // En la web también los parámetros (?vez=..., ?fecha=...) para volver exactamente a la misma pantalla
    const completa = Platform.OS === "web" && typeof window !== "undefined" ? window.location.pathname + window.location.search : ruta;
    EstadoAuth.recordarPantalla(completa);
    router.replace("/auth");
  }, [activa, ruta]);
  return activa;
}
