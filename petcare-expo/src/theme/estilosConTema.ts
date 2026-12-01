/*
 * Modo oscuro en toda la app sin reescribir cada pantalla: `StyleSheet.create` devuelve estilos que, al dibujarse,
 * entregan su versión clara u oscura según el tema. La oscura se arma una vez por estilo cambiando cada color de la
 * paleta clara por el mismo de la oscura (y algunos tonos claros escritos a mano por su equivalente oscuro). El texto
 * blanco se deja blanco: va sobre fondos de color (botones, el verde de las cabeceras).
 *
 * Se instala antes que cualquier pantalla (lo importa `index.js`, el punto de entrada).
 */
import { StyleSheet } from "react-native";
import { PALETA_CLARA, PALETA_OSCURA, Tema, TEXTO_OSCURO } from "../ui/common/tema";

/** Tonos claros escritos a mano en algunas pantallas y su equivalente oscuro. */
const TONOS_SUELTOS: Record<string, string> = {
  "#E3F3F1": "#193744",
  "#EAF6F5": "#193744",
  "#EEF2F1": "#20384A",
  "#F2F4F4": "#20384A",
  "#E6EAE9": "#294153",
  "#E6E6E0": "#294153",
  "#DDDDDD": "#355064",
  "#D5DBE1": "#355064",
  "#9FC7C2": "#355064",
  "#0B2A4A": "#F7FAFC",
};

/** Color claro → oscuro (mayúsculas). Si dos nombres comparten el tono claro, gana el primero de la paleta. */
const OSCURO: Record<string, string> = (() => {
  const m: Record<string, string> = { ...TONOS_SUELTOS };
  for (const clave of Object.keys(PALETA_CLARA) as (keyof typeof PALETA_CLARA)[]) {
    const claro = PALETA_CLARA[clave].toUpperCase();
    if (!(claro in m)) m[claro] = PALETA_OSCURA[clave];
  }
  return m;
})();

const PROPS_DE_TEXTO = new Set(["color", "tintColor", "textDecorationColor"]);

/** El color en modo oscuro; [prop] decide si es texto (el blanco sigue blanco). */
export function colorOscuro(prop: string, valor: string): string {
  const v = valor.trim().toUpperCase();
  if (PROPS_DE_TEXTO.has(prop) && (v === "#FFFFFF" || v === "#FFF")) return valor;
  if (PROPS_DE_TEXTO.has(prop) && v in TEXTO_OSCURO) return TEXTO_OSCURO[v];
  // Velos blancos (tarjetas semitransparentes): el mismo velo sobre el fondo de las tarjetas oscuras
  const velo = /^RGBA\(\s*255\s*,\s*255\s*,\s*255\s*,\s*([\d.]+)\s*\)$/.exec(v);
  if (velo && !PROPS_DE_TEXTO.has(prop)) return `rgba(23, 42, 58, ${velo[1]})`;
  return OSCURO[v] ?? valor;
}

/** Copia de un estilo con los colores en modo oscuro (también dentro de objetos y listas). */
export function oscurecer<T>(estilo: T, prop = ""): T {
  if (typeof estilo === "string") return colorOscuro(prop, estilo) as T;
  if (Array.isArray(estilo)) return estilo.map((x) => oscurecer(x, prop)) as T;
  if (estilo && typeof estilo === "object") {
    const r: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(estilo as Record<string, unknown>)) r[k] = oscurecer(v, k);
    return r as T;
  }
  return estilo;
}

/**
 * Para tablas de colores armadas una sola vez (tonos de un chip, estilos por categoría...): cada valor que se lee
 * sale en su versión oscura si el tema es oscuro.
 */
export function conTema<T extends object>(tabla: T): T {
  const oscuros = new Map<PropertyKey, unknown>();
  return new Proxy(tabla, {
    get(objetivo, clave, receptor) {
      const valor = Reflect.get(objetivo, clave, receptor);
      if (!Tema.oscuro() || typeof clave === "symbol" || typeof valor === "function") return valor;
      if (!oscuros.has(clave)) oscuros.set(clave, oscurecer(valor));
      return oscuros.get(clave);
    },
  });
}

let instalado = false;

export function instalarEstilosConTema(): void {
  if (instalado) return;
  instalado = true;
  const original = StyleSheet.create.bind(StyleSheet);
  const crear = <T extends Record<string, unknown>>(estilos: T): T => {
    const claro = original(estilos as never) as T;
    const oscuros: Partial<T> = {};
    const vivo = {} as T;
    for (const clave of Object.keys(claro) as (keyof T)[]) {
      Object.defineProperty(vivo, clave, {
        enumerable: true,
        get: () => {
          if (!Tema.oscuro()) return claro[clave];
          if (!(clave in oscuros)) oscuros[clave] = oscurecer(claro[clave]);
          return oscuros[clave];
        },
      });
    }
    return vivo;
  };
  (StyleSheet as unknown as { create: typeof crear }).create = crear;
}

instalarEstilosConTema();
