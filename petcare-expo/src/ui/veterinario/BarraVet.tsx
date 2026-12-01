/*
 * Migrado de ui/veterinario/VetBottomNav.kt + view_vet_bottom_nav.xml + menu/bottom_nav_menu_vet.xml: barra inferior
 * blanca con esquinas superiores de 22dp, cuatro solapas (Inicio, Pacientes, Agenda y Más, que abre el panel con el
 * perfil, las notificaciones, las solicitudes, las ventas y el cambio de modo) y, al centro, el botón
 * "+" (Agregar consulta) que sobresale. En Android la barra se repetía en las pantallas de detalle; acá solo vive en
 * las pestañas y las pantallas de detalle se apilan encima.
 */
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { NotificacionesVet } from "../../data/repositorio/notificacionesVet";
import { Sesion } from "../../data/sesion";
import { ModoDeUso } from "../common/ModoDeUso";
import { PanelMas, type OpcionMas } from "../common/PanelMas";
import { VeterinariasHoja } from "../common/VeterinariasHoja";
import { EstadoCascaron } from "./estadoCascaronVet";
import { Colores, sombra, useTema } from "../common/tema";
import { Icono, type NombreIcono } from "../common/Icono";
import { useMargenes } from "../common/Margenes";
import { MenuLateral, useSeccionMarcada } from "../common/MenuLateral";
import { ComercioRepo } from "../../data/repositorio/comercioRepo";
import { useDatos } from "../common/useDatos";
import { Texto } from "../common/Texto";
import { ANCHO_COLUMNA, cursorTocable, estiloFoco, useFoco } from "../common/Web";
import { NavVet } from "./navegacionVet";
import type { SeccionVet } from "./SeccionVet";

const SOLAPAS: { seccion: SeccionVet; titulo: string; icono: NombreIcono }[] = [
  { seccion: "inicio", titulo: "Inicio", icono: "inicio" },
  { seccion: "pacientes", titulo: "Pacientes", icono: "perro" },
  { seccion: "agenda", titulo: "Agenda", icono: "calendario" },
  { seccion: "perfil", titulo: "Más", icono: "masOpciones" },
];

function Solapa({ titulo, icono, activa, alTocar }: { titulo: string; icono: NombreIcono; activa: boolean; alTocar: () => void }) {
  const foco = useFoco();
  const color = activa ? Colores.primaryTeal : Colores.textGray;
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityLabel={titulo}
      accessibilityState={{ selected: activa }}
      onPress={alTocar}
      {...foco.props}
      style={[estilos.solapa, cursorTocable, estiloFoco(foco.enfocado)]}
    >
      <Icono nombre={icono} tamano={24} color={color} />
      <Texto variante="etiqueta" tamano={12} peso={activa ? "bold" : "medium"} color={color} style={{ marginTop: 4 }}>{titulo}</Texto>
    </Pressable>
  );
}

export interface BarraVetProps {
  seleccionada: SeccionVet;
  alElegir: (seccion: SeccionVet) => void;
  /** El botón central: abre AgregarConsulta. */
  alAgregar: () => void;
}

/** Las opciones del panel "Más" del veterinario. */
function opcionesVet(abrirEquipo: () => void): OpcionMas[] {
  const sinLeer = NotificacionesVet.sinLeer;
  const lista: OpcionMas[] = [
    { clave: "perfil", texto: "Mi perfil", icono: "persona", detalle: "Datos, lugares de atención y especialidades", accion: () => NavVet.irAPerfil() },
    { clave: "notificaciones", texto: "Notificaciones", icono: "notificacion", detalle: sinLeer > 0 ? `${sinLeer} sin leer` : undefined, punto: sinLeer > 0, accion: () => EstadoCascaron.abrirAvisos() },
    { clave: "solicitudes", texto: "Solicitudes de acceso", icono: "llave", accion: () => NavVet.solicitudes() },
    { clave: "vacunas", texto: "Vacunas a recordar", icono: "vacuna", accion: () => NavVet.vacunasPendientes() },
  ];
  lista.push({ clave: "internacion", texto: "Internación y guardería", icono: "botiquin", accion: () => NavVet.irAInternacion() });
  lista.push({ clave: "estadisticas", texto: "Estadísticas", icono: "actividad", accion: () => NavVet.irAEstadisticas() });
  if (ComercioRepo.veterinarias.length > 0) lista.push({ clave: "ventas", texto: "Ventas", icono: "grafico", accion: () => NavVet.irAVentas() });
  lista.push({ clave: "equipo", texto: "Mis veterinarias y equipo", icono: "sede", accion: abrirEquipo });
  lista.push({ clave: "configuracion", texto: "Configuración", icono: "ajustes", detalle: "Modo oscuro, avisos y cuenta", accion: () => NavVet.irAConfiguracion() });
  if (Sesion.rolesDisponibles.includes("RECEPCIONISTA")) lista.push({ clave: "modo-recepcion", texto: "Pasar al modo veterinaria", icono: "personas", accion: () => void ModoDeUso.cambiar("RECEPCIONISTA") });
  if (Sesion.rolesDisponibles.includes("DUENO")) lista.push({ clave: "modo-dueno", texto: "Pasar al modo dueño", icono: "perro", accion: () => void ModoDeUso.cambiar("DUENO") });
  return lista;
}

export function BarraVet({ seleccionada, alElegir, alAgregar }: BarraVetProps) {
  useTema();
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
      <View style={[estilos.barra, { paddingBottom: margenes.bottom, backgroundColor: Colores.white }]}>
        <View style={estilos.fila}>
          {solapa(a)}
          {solapa(b)}
          <View style={estilos.hueco} />
          {solapa(c)}
          {solapa(d)}
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Agregar consulta"
          onPress={alAgregar}
          {...foco.props}
          style={[estilos.fab, { bottom: 26 + margenes.bottom }, cursorTocable, estiloFoco(foco.enfocado)]}
        >
          <Icono nombre="mas" tamano={26} color={Colores.white} />
        </Pressable>
      </View>
      <PanelMas visible={mas} opciones={opcionesVet(() => setEquipo(true))} alCerrarSesion={() => NavVet.cerrarSesion()} alCerrar={() => setMas(false)} />
      {equipo ? <VeterinariasHoja alCerrar={() => setEquipo(false)} /> : null}
    </View>
  );
}

/** Secciones del menú lateral fuera de las pestañas. */
const OTRAS_VET = ["ventas", "estadisticas", "internacion", "configuracion"];

/** Sección de una ruta del veterinario: la pestaña, "ventas" o el nombre de una pantalla que se abre encima. */
export function seccionLateralVet(ruta: string): string {
  const primero = ruta.replace(/^\/vet\/?/, "").split("/")[0] ?? "";
  if (primero === "" || primero === "index") return "inicio";
  return primero;
}

/** El formato de escritorio: las cuatro solapas y el botón "Agregar consulta" en el menú lateral. */
export function MenuLateralVet({ ruta }: { ruta: string }) {
  useDatos();
  const seccion = seccionLateralVet(ruta);
  // La ficha de un paciente, un turno o una consulta nueva se abren encima: queda marcada la sección de la que se vino
  const actual = useSeccionMarcada(seccion, [...SOLAPAS.map((s) => s.seccion as string), ...OTRAS_VET].includes(seccion), "inicio");
  const ir: Record<SeccionVet, () => void> = {
    inicio: () => NavVet.irAInicio(),
    pacientes: () => NavVet.irAPacientes(),
    agenda: () => NavVet.irAAgenda(),
    perfil: () => NavVet.irAPerfil(),
  };
  return (
    <MenuLateral
      principal={{ texto: "Agregar consulta", icono: "mas", alTocar: () => NavVet.agregarConsulta() }}
      secciones={SOLAPAS.map((s) => ({
        clave: s.seccion,
        texto: s.seccion === "perfil" ? "Perfil" : s.titulo,
        icono: s.seccion === "perfil" ? "persona" : s.icono,
        activo: actual === s.seccion,
        alTocar: ir[s.seccion],
      }))}
      otras={[
        { clave: "internacion", texto: "Internación", icono: "botiquin", activo: actual === "internacion", alTocar: () => NavVet.irAInternacion() },
        { clave: "estadisticas", texto: "Estadísticas", icono: "actividad", activo: actual === "estadisticas", alTocar: () => NavVet.irAEstadisticas() },
        ...(ComercioRepo.veterinarias.length > 0
          ? [{ clave: "ventas", texto: "Ventas", icono: "grafico" as const, activo: actual === "ventas", alTocar: () => NavVet.irAVentas() }]
          : []),
        { clave: "configuracion", texto: "Configuración", icono: "ajustes", activo: actual === "configuracion", alTocar: () => NavVet.irAConfiguracion() },
      ]}
      alCerrarSesion={() => NavVet.cerrarSesion()}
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
