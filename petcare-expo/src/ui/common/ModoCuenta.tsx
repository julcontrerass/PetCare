/*
 * En qué modo está la cuenta (dueño, veterinario, recepción de una veterinaria o administrador), para que se vea
 * siempre: una pastilla con su color y su ícono arriba del menú lateral y en el encabezado del inicio de cada modo,
 * y la tarjeta de la cuenta (foto, nombre y rol) al pie del menú. En el modo de la veterinaria dice si es la
 * titularidad, la administración o la recepción.
 */
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { CuentaActual } from "../../data/cuentaActual";
import { ClinicasRepo } from "../../data/repositorio/clinicasRepo";
import { Sesion } from "../../data/sesion";
import { Avatar } from "./Avatar";
import { Icono, type NombreIcono } from "./Icono";
import { Colores, useTema } from "./tema";
import { Texto } from "./Texto";
import { conTema } from "../../theme/estilosConTema";

export type ModoCuenta = "dueno" | "veterinario" | "titular" | "administracion" | "recepcion" | "admin";

export const MODOS: Record<ModoCuenta, { titulo: string; pastilla: string; icono: NombreIcono; color: string; fondo: string }> = conTema({
  dueno: { titulo: "Dueño de mascotas", pastilla: "Modo dueño", icono: "perro", color: Colores.accentOrangeDark, fondo: Colores.lightOrange },
  veterinario: { titulo: "Veterinario", pastilla: "Modo veterinario", icono: "veterinario", color: Colores.primaryTeal, fondo: Colores.lightTeal },
  titular: { titulo: "Titular de la veterinaria", pastilla: "Titular", icono: "sede", color: Colores.accentPurple, fondo: Colores.lightPurple },
  administracion: { titulo: "Administración de la veterinaria", pastilla: "Administración", icono: "sede", color: Colores.accentPurple, fondo: Colores.lightPurple },
  recepcion: { titulo: "Recepción", pastilla: "Modo recepción", icono: "personas", color: Colores.accentPurple, fondo: Colores.lightPurple },
  admin: { titulo: "Administrador de PetCare", pastilla: "Modo administrador", icono: "admin", color: Colores.brandNavy, fondo: Colores.iconBlueBg },
});

/** El modo en que entró la cuenta; en el de la veterinaria, según su rol en la veterinaria principal. */
export function modoActual(): ModoCuenta | null {
  switch (CuentaActual.rol) {
    case "DUENO": return "dueno";
    case "VETERINARIO": return "veterinario";
    case "ADMIN": return "admin";
    case "RECEPCIONISTA": {
      const roles = ClinicasRepo.principal?.roles ?? [];
      if (roles.includes("titular")) return "titular";
      if (roles.includes("administrador")) return "administracion";
      return "recepcion";
    }
    default: return null;
  }
}

/** La pastilla del modo ("Modo recepción"), con su color e ícono. */
export function InsigniaModo({ modo = modoActual(), estilo, grande = false }: { modo?: ModoCuenta | null; estilo?: StyleProp<ViewStyle>; grande?: boolean }) {
  if (!modo) return null;
  const m = MODOS[modo];
  return (
    <View accessibilityLabel={`Estás en: ${m.titulo}`} style={[estilos.pastilla, grande ? estilos.pastillaGrande : null, { backgroundColor: m.fondo }, estilo]}>
      <Icono nombre={m.icono} tamano={grande ? 16 : 14} color={m.color} />
      <Texto variante="etiqueta" tamano={grande ? 13 : 12} color={m.color} numberOfLines={1}>{m.pastilla}</Texto>
    </View>
  );
}

/** La cuenta al pie del menú lateral: foto, nombre y rol (con la veterinaria, si es del modo de la veterinaria). */
export function TarjetaCuenta() {
  useTema();
  const modo = modoActual();
  const perfil = Sesion.perfil;
  if (!modo || !perfil) return null;
  const m = MODOS[modo];
  const clinica = modo === "titular" || modo === "administracion" || modo === "recepcion" ? ClinicasRepo.principal?.nombre : null;
  return (
    <View style={[estilos.cuenta, { backgroundColor: Colores.loginBg }]} accessibilityLabel={`${perfil.nombre}, ${m.titulo}${clinica ? ` en ${clinica}` : ""}`}>
      <View>
        <Avatar nombre={perfil.nombre} fotoPath={perfil.foto_path ?? null} tamano={38} />
        <View style={[estilos.sello, { backgroundColor: m.color }]}>
          <Icono nombre={m.icono} tamano={10} color={Colores.white} />
        </View>
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Texto tamano={13.5} negrita numberOfLines={1}>{perfil.nombre}</Texto>
        <Texto variante="chico" tamano={11.5} color={m.color} numberOfLines={1}>{clinica ? `${m.titulo} · ${clinica}` : m.titulo}</Texto>
      </View>
    </View>
  );
}

const estilos = StyleSheet.create({
  pastilla: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", borderRadius: 20, paddingHorizontal: 10, paddingVertical: 5 },
  pastillaGrande: { paddingHorizontal: 12, paddingVertical: 7 },
  cuenta: { flexDirection: "row", alignItems: "center", gap: 10, padding: 10, marginBottom: 6, borderRadius: 14, backgroundColor: Colores.loginBg },
  sello: { position: "absolute", right: -3, bottom: -3, width: 18, height: 18, borderRadius: 9, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: Colores.white },
});
