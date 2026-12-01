/*
 * Barra inferior del modo recepción, igual a la del veterinario (BarraVet): blanca con las esquinas superiores
 * redondeadas, cuatro solapas (Hoy, Agenda, Pacientes, Perfil) y al centro el botón "+" que saca un turno nuevo.
 * En escritorio las mismas solapas van en el menú lateral.
 */
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useDatos } from "../common/useDatos";
import { Sesion } from "../../data/sesion";
import { ModoDeUso } from "../common/ModoDeUso";
import { PanelMas, type OpcionMas } from "../common/PanelMas";
import { VeterinariasHoja } from "../common/VeterinariasHoja";
import { Icono, type NombreIcono } from "../common/Icono";
import { useMargenes } from "../common/Margenes";
import { MarcaVeterinaria } from "../common/LogoVeterinaria";
import { MenuLateral, useSeccionMarcada } from "../common/MenuLateral";
import { Colores, sombra } from "../common/tema";
import { Texto } from "../common/Texto";
import { ANCHO_COLUMNA, cursorTocable, estiloFoco, useFoco } from "../common/Web";
import { NavRecepcion } from "./navegacionRecepcion";
import { ComercioRepo } from "../../data/repositorio/comercioRepo";

export type SeccionRecepcion = "hoy" | "agenda" | "pacientes" | "perfil";

/** Nombre de la ruta de cada pestaña dentro de `src/app/recepcion/(tabs)/`. */
export const RutaDeSeccionRecepcion: Record<SeccionRecepcion, string> = {
  hoy: "index",
  agenda: "agenda",
  pacientes: "pacientes",
  perfil: "perfil",
};

const SOLAPAS: { seccion: SeccionRecepcion; titulo: string; icono: NombreIcono }[] = [
  { seccion: "hoy", titulo: "Hoy", icono: "reloj" },
  { seccion: "agenda", titulo: "Agenda", icono: "calendario" },
  { seccion: "pacientes", titulo: "Pacientes", icono: "perro" },
  { seccion: "perfil", titulo: "Más", icono: "masOpciones" },
];

function Solapa({ titulo, icono, activa, alTocar }: { titulo: string; icono: NombreIcono; activa: boolean; alTocar: () => void }) {
  const foco = useFoco();
  const color = activa ? Colores.primaryTeal : Colores.textGray;
  return (
    <Pressable
      accessibilityRole="tab" accessibilityLabel={titulo} accessibilityState={{ selected: activa }} onPress={alTocar}
      {...foco.props} style={[estilos.solapa, cursorTocable, estiloFoco(foco.enfocado)]}
    >
      <Icono nombre={icono} tamano={24} color={color} />
      <Texto variante="etiqueta" tamano={12} peso={activa ? "bold" : "medium"} color={color} style={{ marginTop: 4 }}>{titulo}</Texto>
    </Pressable>
  );
}

/** Las opciones del panel "Más" de la recepción (y de la titularidad o administración de la veterinaria). */
function opcionesRecepcion(abrirEquipo: () => void): OpcionMas[] {
  const lista: OpcionMas[] = [
    { clave: "perfil", texto: "Mi perfil", icono: "persona", detalle: "Tus datos y tu cuenta", accion: () => NavRecepcion.irAPerfil() },
  ];
  if (ComercioRepo.veterinarias.length > 0) {
    lista.push({ clave: "ventas", texto: "Ventas y stock", icono: "grafico", detalle: "Vender, productos y stock", accion: () => NavRecepcion.irAVentas() });
  }
  lista.push({ clave: "equipo", texto: "Mis veterinarias y equipo", icono: "sede", accion: abrirEquipo });
  lista.push({ clave: "configuracion", texto: "Configuración", icono: "ajustes", detalle: "Modo oscuro y cuenta", accion: () => NavRecepcion.irAConfiguracion() });
  if (Sesion.rolesDisponibles.includes("VETERINARIO")) lista.push({ clave: "modo-vet", texto: "Pasar al modo veterinario", icono: "veterinario", accion: () => void ModoDeUso.cambiar("VETERINARIO") });
  if (Sesion.rolesDisponibles.includes("DUENO")) lista.push({ clave: "modo-dueno", texto: "Pasar al modo dueño", icono: "perro", accion: () => void ModoDeUso.cambiar("DUENO") });
  return lista;
}

export function BarraRecepcion({ seleccionada, alElegir }: { seleccionada: SeccionRecepcion; alElegir: (s: SeccionRecepcion) => void }) {
  const margenes = useMargenes();
  const foco = useFoco();
  const [mas, setMas] = useState(false);
  const [equipo, setEquipo] = useState(false);
  const [a, b, c, d] = SOLAPAS;
  const solapa = (s: (typeof SOLAPAS)[number]) => (
    <Solapa
      key={s.seccion} titulo={s.titulo} icono={s.icono} activa={mas ? s.seccion === "perfil" : s.seccion === seleccionada}
      alTocar={() => (s.seccion === "perfil" ? setMas((x) => !x) : (setMas(false), alElegir(s.seccion)))}
    />
  );
  return (
    <View style={estilos.fuera}>
      <View style={[estilos.barra, { paddingBottom: margenes.bottom }]}>
        <View style={estilos.fila}>
          {solapa(a)}
          {solapa(b)}
          <View style={estilos.hueco} />
          {solapa(c)}
          {solapa(d)}
        </View>
        <Pressable
          accessibilityRole="button" accessibilityLabel="Nuevo turno" onPress={() => NavRecepcion.nuevoTurno()} {...foco.props}
          style={[estilos.fab, { bottom: 26 + margenes.bottom }, cursorTocable, estiloFoco(foco.enfocado)]}
        >
          <Icono nombre="mas" tamano={26} color={Colores.white} />
        </Pressable>
      </View>
      <PanelMas visible={mas} opciones={opcionesRecepcion(() => setEquipo(true))} alCerrarSesion={() => NavRecepcion.cerrarSesion()} alCerrar={() => setMas(false)} />
      {equipo ? <VeterinariasHoja alCerrar={() => setEquipo(false)} /> : null}
    </View>
  );
}

/** Sección de una ruta de la recepción: la pestaña, "ventas" o el nombre de una pantalla que se abre encima. */
function seccionLateral(ruta: string): string {
  const primero = ruta.replace(/^\/recepcion\/?/, "").split("/")[0] ?? "";
  if (primero === "" || primero === "index") return "hoy";
  return primero;
}

/** El formato de escritorio: las cuatro solapas y "Nuevo turno" en el menú lateral. */
export function MenuLateralRecepcion({ ruta }: { ruta: string }) {
  // Se redibuja cuando cambian los datos: al aprobarse la veterinaria aparece "Ventas y stock" sin recargar
  useDatos();
  const seccion = seccionLateral(ruta);
  // "Turno nuevo" se abre encima: queda marcada la sección de la que se vino
  const actual = useSeccionMarcada(seccion, ["hoy", "agenda", "pacientes", "perfil", "ventas", "configuracion"].includes(seccion), "hoy");
  const ir: Record<SeccionRecepcion, () => void> = {
    hoy: () => NavRecepcion.irAHoy(),
    agenda: () => NavRecepcion.irAAgenda(),
    pacientes: () => NavRecepcion.irAPacientes(),
    perfil: () => NavRecepcion.irAPerfil(),
  };
  return (
    <MenuLateral
      marca={<MarcaVeterinaria />}
      principal={{ texto: "Nuevo turno", icono: "mas", alTocar: () => NavRecepcion.nuevoTurno() }}
      secciones={SOLAPAS.map((s) => ({
        clave: s.seccion, texto: s.seccion === "perfil" ? "Perfil" : s.titulo, icono: s.seccion === "perfil" ? "persona" : s.icono,
        activo: actual === s.seccion, alTocar: ir[s.seccion],
      }))}
      otras={[
        ...(ComercioRepo.veterinarias.length > 0
          ? [{ clave: "ventas", texto: "Ventas y stock", icono: "grafico" as const, activo: actual === "ventas", alTocar: () => NavRecepcion.irAVentas() }]
          : []),
        { clave: "configuracion", texto: "Configuración", icono: "ajustes", activo: actual === "configuracion", alTocar: () => NavRecepcion.irAConfiguracion() },
      ]}
      alCerrarSesion={() => NavRecepcion.cerrarSesion()}
    />
  );
}

const estilos = StyleSheet.create({
  fuera: { alignItems: "center", backgroundColor: Colores.loginBg },
  barra: {
    width: "100%", maxWidth: ANCHO_COLUMNA, backgroundColor: Colores.white, borderTopLeftRadius: 22, borderTopRightRadius: 22,
    ...sombra(3),
  },
  fila: { flexDirection: "row", height: 80, paddingTop: 12 },
  solapa: { flex: 1, alignItems: "center", justifyContent: "flex-start", minHeight: 44 },
  hueco: { flex: 1 },
  fab: {
    position: "absolute", alignSelf: "center", width: 56, height: 56, borderRadius: 16, backgroundColor: Colores.primaryTeal,
    alignItems: "center", justifyContent: "center", ...sombra(3),
  },
});
