/*
 * Dónde está el teléfono (o la computadora), solo cuando el dueño lo pide para ver lo más cercano. Se pide permiso
 * en ese momento y la ubicación no se guarda ni se manda a ningún lado: solo se usa para ordenar en pantalla.
 */
import * as Location from "expo-location";
import type { Punto } from "../util/geo";

export type ResultadoUbicacion = { punto: Punto } | { error: "sin_permiso" | "no_disponible" };

export const Ubicacion = {
  async actual(): Promise<ResultadoUbicacion> {
    try {
      const permiso = await Location.requestForegroundPermissionsAsync();
      if (!permiso.granted) return { error: "sin_permiso" };
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      return { punto: { latitud: pos.coords.latitude, longitud: pos.coords.longitude } };
    } catch {
      return { error: "no_disponible" };
    }
  },
};
