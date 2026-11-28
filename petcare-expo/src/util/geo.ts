/*
 * Cuentas de mapa: distancia entre dos puntos y cómo se mueve el centro de un mapa de Google (proyección de Mercator)
 * cuando se toca un punto de la imagen. Sin dependencias.
 */

export interface Punto {
  latitud: number;
  longitud: number;
}

const RADIO_TIERRA_KM = 6371;
const rad = (g: number) => (g * Math.PI) / 180;

/** Distancia en línea recta, en kilómetros (fórmula del haversine). */
export function distanciaKm(a: Punto, b: Punto): number {
  const dLat = rad(b.latitud - a.latitud);
  const dLon = rad(b.longitud - a.longitud);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.latitud)) * Math.cos(rad(b.latitud)) * Math.sin(dLon / 2) ** 2;
  return 2 * RADIO_TIERRA_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** "a 350 m", "a 2,4 km", "a 15 km". */
export function textoDistancia(km: number): string {
  if (km < 1) return `a ${Math.max(10, Math.round((km * 1000) / 10) * 10)} m`;
  if (km < 10) return `a ${km.toFixed(1).replace(".", ",")} km`;
  return `a ${Math.round(km)} km`;
}

/** Píxeles del mundo a ese zoom (Google: 256 · 2^zoom de lado). */
function aPixeles(p: Punto, zoom: number): { x: number; y: number } {
  const lado = 256 * 2 ** zoom;
  const s = Math.sin(rad(Math.max(-85, Math.min(85, p.latitud))));
  return { x: ((p.longitud + 180) / 360) * lado, y: (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * lado };
}

function dePixeles(x: number, y: number, zoom: number): Punto {
  const lado = 256 * 2 ** zoom;
  const n = Math.PI - (2 * Math.PI * y) / lado;
  return { latitud: (180 / Math.PI) * Math.atan(Math.sinh(n)), longitud: (x / lado) * 360 - 180 };
}

/**
 * El punto del mapa que se tocó: [centro] es el centro del mapa, (dx, dy) cuánto se corrió el toque desde el centro,
 * en puntos del mapa (no de la pantalla), con y hacia abajo.
 */
export function puntoTocado(centro: Punto, dx: number, dy: number, zoom: number): Punto {
  const c = aPixeles(centro, zoom);
  return dePixeles(c.x + dx, c.y + dy, zoom);
}
