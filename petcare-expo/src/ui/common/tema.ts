/**
 * Tema del kit: reexporta la paleta, las fuentes, el espaciado y los radios, y define las sombras.
 * Todo el kit (y las pantallas) importan desde acá.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useSyncExternalStore } from "react";
import { Platform, type ViewStyle } from "react-native";
import { Colores } from "../../theme/colores";

export { Colores } from "../../theme/colores";
export type { NombreColor } from "../../theme/colores";
export { Fuentes, Espaciado, Radios } from "../../theme/tipografia";

export type ModoTema = "claro" | "oscuro";

/**
 * Blanco que sigue blanco en modo oscuro: botones y círculos sobre el verde de las cabeceras. (El blanco de la
 * paleta pasa a ser el fondo de las tarjetas oscuras.)
 */
export const BLANCO_SOBRE_COLOR = "#FFFFFFF7";
/** Verde de la marca para texto e íconos en modo oscuro (el de siempre no se lee sobre fondo oscuro). */
export const VERDE_TEXTO_OSCURO = "#4CC3B8";

/**
 * Colores de estado escritos como texto o ícono y su versión clara para modo oscuro (los de siempre no se leen sobre
 * sus fondos oscuros). Como fondo (botones) se quedan como están.
 */
export const TEXTO_OSCURO: Record<string, string> = {
  "#02797A": VERDE_TEXTO_OSCURO,
  "#1B8A5A": "#5FD39A",
  "#E5484D": "#FF8A8E",
  "#8B5CF6": "#B79BFF",
  "#C77700": "#FFD28A",
};

/** El color de un texto o un ícono según el tema: en oscuro el verde de la marca y los de estado se aclaran. */
export function tonoDeTexto(color: string): string {
  if (modo !== "oscuro") return color;
  const c = color.toUpperCase();
  if (c in TEXTO_OSCURO) return TEXTO_OSCURO[c];
  // El "blanco" de la paleta en oscuro es el fondo de las tarjetas: como texto o ícono siempre se quiso blanco (va sobre
  // botones y cabeceras de color)
  if (c === PALETA_OSCURA.white.toUpperCase()) return "#FFFFFF";
  return color;
}

/** Fondo claro detrás del logo de PetCare en modo oscuro (el logo tiene letras oscuras). */
export const FONDO_LOGO_OSCURO = "#F2F5F4";

const CLAVE_TEMA = "petcare_tema";
export const PALETA_CLARA: Record<keyof typeof Colores, string> = { ...Colores };
export const PALETA_OSCURA: Record<keyof typeof Colores, string> = {
  ...PALETA_CLARA,
  black: "#F7FAFC",
  white: "#172A3A",
  brandNavy: "#F7FAFC",
  lightGray: "#20384A",
  textGray: "#BDD0DC",
  lightTeal: "#1D4852",
  lightOrange: "#4A3820",
  accentOrangeDark: "#FFD28A",
  lightGreen: "#1E4938",
  lightRed: "#4A282D",
  lightPurple: "#3E3157",
  iconBlueBg: "#20384A",
  iconGreenBg: "#1E4938",
  iconOrangeBg: "#4A3820",
  iconPurpleBg: "#3E3157",
  iconPinkBg: "#4A303D",
  iconTealBg: "#1D4852",
  dividerColor: "#355064",
  dividerLight: "#294153",
  tealDark: "#A3DCD7",
  loginBg: "#102231",
  loginFieldStroke: "#355064",
  textAviso: "#BDD0DC",
  lightTealSoft: "#193744",
};

let modo: ModoTema = "claro";
const oyentes = new Set<() => void>();

function avisar() {
  for (const oyente of oyentes) oyente();
}

export const Tema = {
  modo(): ModoTema {
    return modo;
  },
  oscuro(): boolean {
    return modo === "oscuro";
  },
  async cargar(): Promise<void> {
    try {
      const guardado = await AsyncStorage.getItem(CLAVE_TEMA);
      if (guardado === "oscuro" || guardado === "claro") await this.cambiar(guardado);
    } catch {
      // Modo claro por defecto si el almacenamiento no está disponible.
    }
  },
  async cambiar(nuevo: ModoTema): Promise<void> {
    modo = nuevo;
    Object.assign(Colores, nuevo === "oscuro" ? PALETA_OSCURA : PALETA_CLARA);
    avisar();
    try {
      await AsyncStorage.setItem(CLAVE_TEMA, nuevo);
    } catch {
      // El cambio sigue funcionando durante esta sesión.
    }
  },
  alternar(): Promise<void> {
    return this.cambiar(modo === "oscuro" ? "claro" : "oscuro");
  },
  suscribir(oyente: () => void): () => void {
    oyentes.add(oyente);
    return () => oyentes.delete(oyente);
  },
};

export function useTema(): ModoTema {
  return useSyncExternalStore(Tema.suscribir, Tema.modo, Tema.modo);
}

/** Niveles de elevación: 0 ninguna, 1 tarjetas (2dp), 2 (4dp), 3 barra inferior (8dp), 4 banner y menús (10dp). */
export type NivelSombra = 0 | 1 | 2 | 3 | 4;

const ELEVACION: Record<NivelSombra, number> = { 0: 0, 1: 2, 2: 4, 3: 8, 4: 10 };

/**
 * Elevación suave multiplataforma: `elevation` en Android, `shadow*` en iOS y `boxShadow` en la web
 * (sin las advertencias de `shadow*` de react-native-web).
 */
export function sombra(nivel: NivelSombra = 1): ViewStyle {
  const e = ELEVACION[nivel];
  if (e === 0) return {};
  if (Platform.OS === "web") {
    return { boxShadow: `0px ${e / 2}px ${e * 1.5}px rgba(11, 42, 74, ${0.06 + e * 0.008})` };
  }
  if (Platform.OS === "android") return { elevation: e };
  return {
    shadowColor: Colores.brandNavy,
    shadowOpacity: 0.06 + e * 0.008,
    shadowRadius: e * 1.2,
    shadowOffset: { width: 0, height: e / 2 },
  };
}
